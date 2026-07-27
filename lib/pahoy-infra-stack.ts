import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { PaHoyNetworkingConstruct } from './constructs/networking';
import { PaHoyDatabaseConstruct } from './constructs/database';
// import { PaHoyAuthConstruct } from './constructs/auth';
import { PaHoyElasticBeanstalkConstruct } from './constructs/elastic-beanstalk';
import { PaHoyDnsConstruct } from './constructs/dns';
import { PaHoyGitHubOidcConstruct } from './constructs/github-oidc';
import { PaHoyBillingConstruct } from './constructs/billing';
import { PaHoySpaHostingConstruct } from './constructs/spa-hosting';
import { PaHoyImageStorageConstruct } from './constructs/image-storage';
import { PaHoyApiCloudFrontConstruct } from './constructs/api-cloudfront';

export interface PaHoyInfraStackProps extends cdk.StackProps {
  readonly environment: 'development' | 'production';
  // readonly googleClientId: string; // DISABLED: Cognito removed
  readonly githubOrg: string;
  readonly githubRepo: string;           // backend repo (EB + OIDC)
  readonly githubBranch?: string;  // default: 'main'
  readonly alertEmail: string;
}

export class PaHoyInfraStack extends cdk.Stack {
  public readonly networking: PaHoyNetworkingConstruct;
  public readonly database: PaHoyDatabaseConstruct;
  // public readonly auth: PaHoyAuthConstruct; // DISABLED: Cognito removed
  public readonly elasticBeanstalk: PaHoyElasticBeanstalkConstruct;
  public readonly dns: PaHoyDnsConstruct;
  public readonly spaHosting: PaHoySpaHostingConstruct;
  public readonly landingHosting: PaHoySpaHostingConstruct;
  public readonly imageStorage: PaHoyImageStorageConstruct;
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

    // DISABLED: Cognito removed
    // // Validar googleClientId
    // if (!props.googleClientId || props.googleClientId.trim() === '') {
    //   throw new Error('googleClientId es requerido');
    // }

    // Validar githubOrg
    if (!props.githubOrg || props.githubOrg.trim() === '') {
      throw new Error('githubOrg es requerido');
    }

    // Validar githubRepo
    if (!props.githubRepo || props.githubRepo.trim() === '') {
      throw new Error('githubRepo es requerido');
    }

    // DISABLED: Cognito removed
    // // Leer Google client secret desde Secrets Manager
    // const googleClientSecret = cdk.SecretValue.secretsManager(
    //   'PaHoyGoogleOAuthSecret',
    // );

    // Instanciar constructs
    this.networking = new PaHoyNetworkingConstruct(this, 'Networking');

    this.database = new PaHoyDatabaseConstruct(this, 'Database', {
      vpc: this.networking.vpc,
      environment: props.environment,
    });

    // DISABLED: Cognito removed
    // this.auth = new PaHoyAuthConstruct(this, 'Auth', {
    //   environment: props.environment,
    //   googleClientId: props.googleClientId,
    //   googleClientSecret,
    // });

    this.elasticBeanstalk = new PaHoyElasticBeanstalkConstruct(this, 'ElasticBeanstalk', {
      vpc: this.networking.vpc,
      dbSecurityGroup: this.database.instance.connections.securityGroups[0],
      dbSecret: this.database.secret!,
    });

    this.dns = new PaHoyDnsConstruct(this, 'Dns', {
      environmentUrl: this.elasticBeanstalk.environment.attrEndpointUrl,
    });

    // API CloudFront: HTTPS termination for api.pahoy.online
    // The EB CNAME includes a hash (e.g., eba-xxx) assigned at environment creation.
    // It's stable for the lifetime of the environment. Pass via context to avoid hardcoding.
    const ebDomainName = this.node.tryGetContext('ebDomainName')
      ?? 'pahoy-env.eba-tapy5xir.us-east-1.elasticbeanstalk.com';

    this.apiCloudFront = new PaHoyApiCloudFrontConstruct(this, 'ApiCloudFront', {
      ebDomainName,
      hostedZone: this.dns.hostedZone,
    });

    // SPA Hosting: S3 + CloudFront (replaces Amplify)
    const spaWebAclArn = this.node.tryGetContext('spaWebAclArn')
      ?? 'arn:aws:wafv2:us-east-1:578109960056:global/webacl/CreatedByCloudFront-915199f2/3a9623cc-4154-48d7-91af-2e2c19700701';

    this.spaHosting = new PaHoySpaHostingConstruct(this, 'SpaHosting', {
      domainName: 'app.pahoy.online',
      hostedZone: this.dns.hostedZone,
      environment: props.environment,
      webAclId: spaWebAclArn,
    });

    // Landing page: S3 + CloudFront para pahoy.online (sitio estático HTML/CSS/JS)
    this.landingHosting = new PaHoySpaHostingConstruct(this, 'LandingHosting', {
      domainName: 'pahoy.online',
      hostedZone: this.dns.hostedZone,
      environment: props.environment,
      bucketPrefix: 'pahoy-landing',
    });

    // Image storage: S3 bucket publico para imagenes del sitio
    this.imageStorage = new PaHoyImageStorageConstruct(this, 'ImageStorage', {
      environment: props.environment,
      uploaderRole: this.elasticBeanstalk.instanceRole,
    });

    this.githubOidc = new PaHoyGitHubOidcConstruct(this, 'GitHubOidc', {
      githubOrg: props.githubOrg,
      githubRepo: props.githubRepo,
      githubBranchPattern: props.githubBranch,
      ebApplicationName: this.elasticBeanstalk.application.applicationName ?? 'pahoy-app',
      ebEnvironmentName: this.elasticBeanstalk.environment.environmentName ?? 'pahoy-env',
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

    // DISABLED: Cognito removed
    // new cdk.CfnOutput(this, 'PaHoyUserPoolId', {
    //   value: this.auth.userPool.userPoolId,
    // });

    // new cdk.CfnOutput(this, 'PaHoyUserPoolClientId', {
    //   value: this.auth.userPoolClient.userPoolClientId,
    // });

    // new cdk.CfnOutput(this, 'PaHoyLoginDomainUrl', {
    //   value: this.auth.domain.domainName,
    // });

    new cdk.CfnOutput(this, 'PaHoyGitHubActionsRoleArn', {
      value: this.githubOidc.deployRole.roleArn,
    });

    new cdk.CfnOutput(this, 'PaHoyGitHubActionsFrontendRoleArn', {
      value: this.githubOidc.frontendDeployRole?.roleArn ?? 'N/A',
      description: 'IAM role ARN for pahoy-front GitHub Actions to deploy SPA to S3+CloudFront',
    });

    new cdk.CfnOutput(this, 'PaHoyEbApplicationName', {
      value: this.elasticBeanstalk.application.applicationName ?? 'pahoy-app',
    });

    new cdk.CfnOutput(this, 'PaHoyEbEnvironmentName', {
      value: this.elasticBeanstalk.environment.environmentName ?? 'pahoy-env',
    });

    new cdk.CfnOutput(this, 'PaHoyAwsRegion', {
      value: this.region,
    });

    new cdk.CfnOutput(this, 'PaHoyApiDomainUrl', {
      value: 'api.pahoy.online',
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

    new cdk.CfnOutput(this, 'PaHoyImagesBucketName', {
      value: this.imageStorage.bucket.bucketName,
      description: 'S3 bucket para almacenamiento publico de imagenes',
    });

    new cdk.CfnOutput(this, 'PaHoyImagesBucketUrl', {
      value: `https://${this.imageStorage.bucket.bucketRegionalDomainName}`,
      description: 'URL base para acceder a las imagenes publicas',
    });
  }
}
