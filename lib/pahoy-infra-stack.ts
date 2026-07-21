import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { PaHoyNetworkingConstruct } from './constructs/networking';
import { PaHoyDatabaseConstruct } from './constructs/database';
import { PaHoyAuthConstruct } from './constructs/auth';
import { PaHoyElasticBeanstalkConstruct } from './constructs/elastic-beanstalk';
import { PaHoyDnsConstruct } from './constructs/dns';
import { PaHoyGitHubOidcConstruct } from './constructs/github-oidc';
import { PaHoyBillingConstruct } from './constructs/billing';

export interface PaHoyInfraStackProps extends cdk.StackProps {
  readonly environment: 'development' | 'production';
  readonly googleClientId: string;
  readonly githubOrg: string;
  readonly githubRepo: string;
  readonly githubBranch?: string;  // default: 'main'
  readonly alertEmail: string;
}

export class PaHoyInfraStack extends cdk.Stack {
  public readonly networking: PaHoyNetworkingConstruct;
  public readonly database: PaHoyDatabaseConstruct;
  public readonly auth: PaHoyAuthConstruct;
  public readonly elasticBeanstalk: PaHoyElasticBeanstalkConstruct;
  public readonly dns: PaHoyDnsConstruct;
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

    // Validar googleClientId
    if (!props.googleClientId || props.googleClientId.trim() === '') {
      throw new Error('googleClientId es requerido');
    }

    // Validar githubOrg
    if (!props.githubOrg || props.githubOrg.trim() === '') {
      throw new Error('githubOrg es requerido');
    }

    // Validar githubRepo
    if (!props.githubRepo || props.githubRepo.trim() === '') {
      throw new Error('githubRepo es requerido');
    }

    // Leer Google client secret desde Secrets Manager
    const googleClientSecret = cdk.SecretValue.secretsManager(
      'PaHoyGoogleOAuthSecret',
    );

    // Instanciar constructs
    this.networking = new PaHoyNetworkingConstruct(this, 'Networking');

    this.database = new PaHoyDatabaseConstruct(this, 'Database', {
      vpc: this.networking.vpc,
      environment: props.environment,
    });

    this.auth = new PaHoyAuthConstruct(this, 'Auth', {
      environment: props.environment,
      googleClientId: props.googleClientId,
      googleClientSecret,
    });

    this.elasticBeanstalk = new PaHoyElasticBeanstalkConstruct(this, 'ElasticBeanstalk', {
      vpc: this.networking.vpc,
      dbSecurityGroup: this.database.instance.connections.securityGroups[0],
      dbSecret: this.database.secret!,
    });

    this.dns = new PaHoyDnsConstruct(this, 'Dns', {
      environmentUrl: this.elasticBeanstalk.environment.attrEndpointUrl,
    });

    this.githubOidc = new PaHoyGitHubOidcConstruct(this, 'GitHubOidc', {
      githubOrg: props.githubOrg,
      githubRepo: props.githubRepo,
      githubBranchPattern: props.githubBranch,
      ebApplicationName: this.elasticBeanstalk.application.applicationName ?? 'pahoy-app',
      ebEnvironmentName: this.elasticBeanstalk.environment.environmentName ?? 'pahoy-env',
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

    new cdk.CfnOutput(this, 'PaHoyUserPoolId', {
      value: this.auth.userPool.userPoolId,
    });

    new cdk.CfnOutput(this, 'PaHoyUserPoolClientId', {
      value: this.auth.userPoolClient.userPoolClientId,
    });

    new cdk.CfnOutput(this, 'PaHoyLoginDomainUrl', {
      value: this.auth.domain.domainName,
    });

    new cdk.CfnOutput(this, 'PaHoyGitHubActionsRoleArn', {
      value: this.githubOidc.deployRole.roleArn,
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
  }
}
