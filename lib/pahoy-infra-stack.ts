import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { PaHoyNetworkingConstruct } from './constructs/networking';
import { PaHoyDatabaseConstruct } from './constructs/database';
import { PaHoyEcrConstruct } from './constructs/ecr';
import { PaHoyDnsConstruct } from './constructs/dns';
import { PaHoyGitHubOidcConstruct } from './constructs/github-oidc';
import { PaHoyBillingConstruct } from './constructs/billing';
import { PaHoySpaHostingConstruct } from './constructs/spa-hosting';
import { PaHoyImageStorageConstruct } from './constructs/image-storage';
import { PaHoySecretsConstruct } from './constructs/secrets';
import { PaHoyEc2DockerConstruct } from './constructs/ec2-docker';
import { PaHoyApiCloudFrontConstruct } from './constructs/api-cloudfront';

const SSM_SECRET_PREFIX = '/pahoy/dev';
const ORIGIN_DOMAIN = 'origin.pahoy.online';

export interface PaHoyInfraStackProps extends cdk.StackProps {
  readonly environment: 'development' | 'production';
  readonly githubOrg: string;
  readonly githubRepo: string;           // backend repo (ECR + OIDC)
  readonly githubBranch?: string;        // default: 'main'
  readonly alertEmail: string;
}

export class PaHoyInfraStack extends cdk.Stack {
  public readonly networking: PaHoyNetworkingConstruct;
  public readonly database: PaHoyDatabaseConstruct;
  public readonly ecr: PaHoyEcrConstruct;
  public readonly dns: PaHoyDnsConstruct;
  public readonly spaHosting: PaHoySpaHostingConstruct;
  public readonly landingHosting: PaHoySpaHostingConstruct;
  public readonly imageStorage: PaHoyImageStorageConstruct;
  public readonly secrets: PaHoySecretsConstruct;
  public readonly ec2Docker: PaHoyEc2DockerConstruct;
  public readonly apiCloudFront: PaHoyApiCloudFrontConstruct;
  public readonly githubOidc: PaHoyGitHubOidcConstruct;
  public readonly billing: PaHoyBillingConstruct;

  constructor(scope: Construct, id: string, props: PaHoyInfraStackProps) {
    super(scope, id, props);

    // Validar environment
    if (!['development', 'production'].includes(props.environment)) {
      throw new Error(
        "Valor de environment inválido. Valores permitidos: 'development', 'production'",
      );
    }

    // Validar githubOrg
    if (!props.githubOrg || props.githubOrg.trim() === '') {
      throw new Error('githubOrg es requerido');
    }

    // Validar githubRepo
    if (!props.githubRepo || props.githubRepo.trim() === '') {
      throw new Error('githubRepo es requerido');
    }

    // Instanciar constructs
    this.networking = new PaHoyNetworkingConstruct(this, 'Networking');

    this.database = new PaHoyDatabaseConstruct(this, 'Database', {
      vpc: this.networking.vpc,
      environment: props.environment,
    });

    // Container registries for the Node backend services.
    this.ecr = new PaHoyEcrConstruct(this, 'Ecr', {
      environment: props.environment,
    });

    this.dns = new PaHoyDnsConstruct(this, 'Dns', {
      environmentUrl: ORIGIN_DOMAIN,
    });

    // Private media bucket (presigned uploads/downloads only).
    this.imageStorage = new PaHoyImageStorageConstruct(this, 'ImageStorage', {
      environment: props.environment,
    });

    // S3 credentials for the backend, stored as SSM SecureStrings (D2/D4).
    this.secrets = new PaHoySecretsConstruct(this, 'Secrets', {
      bucket: this.imageStorage.bucket,
      ssmPrefix: SSM_SECRET_PREFIX,
    });

    // Docker assets are injected into the EC2 user-data at synth time.
    const dockerDir = path.join(__dirname, '..', 'docker');
    const dockerCompose = fs.readFileSync(
      path.join(dockerDir, 'docker-compose.aws.yml'),
      'utf8',
    );
    const nginxConf = fs.readFileSync(path.join(dockerDir, 'nginx.conf'), 'utf8');

    // Single EC2 host running the backend via Docker Compose.
    this.ec2Docker = new PaHoyEc2DockerConstruct(this, 'Ec2Docker', {
      vpc: this.networking.vpc,
      environment: props.environment,
      dbSecurityGroup: this.database.instance.connections.securityGroups[0],
      dbSecret: this.database.secret!,
      mediaBucket: this.imageStorage.bucket,
      apiRepository: this.ecr.apiRepository,
      gatewayRepository: this.ecr.gatewayRepository,
      hostedZone: this.dns.hostedZone,
      originSubdomain: 'origin',
      ssmPrefix: SSM_SECRET_PREFIX,
      dockerCompose,
      nginxConf,
    });

    // The instance role also gets direct S3 access (fallback path).
    this.imageStorage.grantAccess(this.ec2Docker.role);

    // The user-data reads the S3 credentials from SSM at first boot by name, so
    // there is no token reference that would order instance creation after the
    // parameters; without this the instance can boot before they exist and the
    // bootstrap aborts under `set -e`.
    this.ec2Docker.instance.node.addDependency(this.secrets.accessKeyIdParameter);
    this.ec2Docker.instance.node.addDependency(this.secrets.secretAccessKeyParameter);

    // API CloudFront: HTTPS termination for api.pahoy.online → EC2 origin :80.
    this.apiCloudFront = new PaHoyApiCloudFrontConstruct(this, 'ApiCloudFront', {
      originDomainName: this.ec2Docker.originDomainName,
      hostedZone: this.dns.hostedZone,
    });

    // SPA Hosting: S3 + CloudFront for app.pahoy.online.
    const spaWebAclArn = this.node.tryGetContext('spaWebAclArn')
      ?? 'arn:aws:wafv2:us-east-1:578109960056:global/webacl/CreatedByCloudFront-915199f2/3a9623cc-4154-48d7-91af-2e2c19700701';

    this.spaHosting = new PaHoySpaHostingConstruct(this, 'SpaHosting', {
      domainName: 'app.pahoy.online',
      hostedZone: this.dns.hostedZone,
      environment: props.environment,
      webAclId: spaWebAclArn,
    });

    // Landing page: S3 + CloudFront for pahoy.online.
    this.landingHosting = new PaHoySpaHostingConstruct(this, 'LandingHosting', {
      domainName: 'pahoy.online',
      hostedZone: this.dns.hostedZone,
      environment: props.environment,
      bucketPrefix: 'pahoy-landing',
    });

    this.githubOidc = new PaHoyGitHubOidcConstruct(this, 'GitHubOidc', {
      githubOrg: props.githubOrg,
      githubRepo: props.githubRepo,
      githubBranchPattern: props.githubBranch,
      ecrRepositoryArns: [
        this.ecr.apiRepository.repositoryArn,
        this.ecr.gatewayRepository.repositoryArn,
      ],
      instanceArn: `arn:${this.partition}:ec2:${this.region}:${this.account}:instance/${this.ec2Docker.instance.instanceId}`,
      githubFrontendRepo: 'pahoy-front',
      spaBucketArn: this.spaHosting.bucket.bucketArn,
      cloudFrontDistributionArn: `arn:aws:cloudfront::${this.account}:distribution/${this.spaHosting.distribution.distributionId}`,
      githubLandingRepo: 'pahoy-landing',
      landingBucketArn: this.landingHosting.bucket.bucketArn,
      landingCloudFrontDistributionArn: `arn:aws:cloudfront::${this.account}:distribution/${this.landingHosting.distribution.distributionId}`,
    });

    // Billing monitoring
    this.billing = new PaHoyBillingConstruct(this, 'Billing', {
      alertEmail: props.alertEmail,
    });

    // CfnOutputs
    new cdk.CfnOutput(this, 'PaHoyBillingTopicArn', {
      value: this.billing.topic.topicArn,
    });

    new cdk.CfnOutput(this, 'PaHoyDbSecretName', {
      value: this.database.secret?.secretName ?? 'No secret found',
    });

    new cdk.CfnOutput(this, 'PaHoyApiEcrUri', {
      value: this.ecr.apiRepository.repositoryUri,
      description: 'ECR repository URI for the API image',
    });

    new cdk.CfnOutput(this, 'PaHoyGatewayEcrUri', {
      value: this.ecr.gatewayRepository.repositoryUri,
      description: 'ECR repository URI for the gateway image',
    });

    new cdk.CfnOutput(this, 'PaHoyInstanceId', {
      value: this.ec2Docker.instance.instanceId,
      description: 'EC2 instance ID (SSM RunCommand target: PAHOY_INSTANCE_ID)',
    });

    new cdk.CfnOutput(this, 'PaHoyInstancePublicDns', {
      value: this.ec2Docker.instance.instancePublicDnsName,
      description: 'Public DNS name of the EC2 Docker host',
    });

    new cdk.CfnOutput(this, 'PaHoyOriginDomain', {
      value: this.ec2Docker.originDomainName,
      description: 'Stable CloudFront HTTP origin domain',
    });

    new cdk.CfnOutput(this, 'PaHoyMediaBucketName', {
      value: this.imageStorage.bucket.bucketName,
      description: 'Private S3 bucket for user media (presigned access)',
    });

    new cdk.CfnOutput(this, 'PaHoySsmSecretPrefix', {
      value: SSM_SECRET_PREFIX,
      description: 'SSM parameter path holding SecureString secrets',
    });

    new cdk.CfnOutput(this, 'PaHoyGitHubActionsRoleArn', {
      value: this.githubOidc.deployRole.roleArn,
    });

    new cdk.CfnOutput(this, 'PaHoyGitHubActionsFrontendRoleArn', {
      value: this.githubOidc.frontendDeployRole?.roleArn ?? 'N/A',
      description: 'IAM role ARN for pahoy-front GitHub Actions to deploy SPA to S3+CloudFront',
    });

    new cdk.CfnOutput(this, 'PaHoyAwsRegion', {
      value: this.region,
    });

    new cdk.CfnOutput(this, 'PaHoyApiDomainUrl', {
      value: `https://api.pahoy.online`,
      description: 'Public HTTPS API domain (CloudFront)',
    });

    new cdk.CfnOutput(this, 'PaHoySpaUrl', {
      value: `https://${this.spaHosting.fullDomain}`,
      description: 'URL of the PaHoy SPA frontend',
    });

    new cdk.CfnOutput(this, 'PaHoySpaBucketName', {
      value: this.spaHosting.bucket.bucketName,
      description: 'S3 bucket for SPA static files (deploy with: aws s3 sync dist/ s3://BUCKET)',
    });

    new cdk.CfnOutput(this, 'PaHoyCloudFrontDistributionId', {
      value: this.spaHosting.distribution.distributionId,
      description: 'CloudFront distribution ID (invalidate after deploy: aws cloudfront create-invalidation)',
    });

    new cdk.CfnOutput(this, 'PaHoyLandingUrl', {
      value: `https://${this.landingHosting.fullDomain}`,
      description: 'URL of the PaHoy landing page',
    });

    new cdk.CfnOutput(this, 'PaHoyLandingBucketName', {
      value: this.landingHosting.bucket.bucketName,
      description: 'S3 bucket for landing page static files (deploy with: aws s3 sync dist/ s3://BUCKET)',
    });

    new cdk.CfnOutput(this, 'PaHoyLandingCloudFrontDistributionId', {
      value: this.landingHosting.distribution.distributionId,
      description: 'CloudFront distribution ID for landing page',
    });

    new cdk.CfnOutput(this, 'PaHoyGitHubActionsLandingRoleArn', {
      value: this.githubOidc.landingDeployRole?.roleArn ?? 'N/A',
      description: 'IAM role ARN for pahoy-landing GitHub Actions to deploy to S3+CloudFront',
    });
  }
}
