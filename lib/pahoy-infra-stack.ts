import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { PaHoyNetworkingConstruct } from './constructs/networking';
import { PaHoyDatabaseConstruct } from './constructs/database';
import { PaHoyAuthConstruct } from './constructs/auth';

export interface PaHoyInfraStackProps extends cdk.StackProps {
  readonly environment: 'development' | 'production';
  readonly googleClientId: string;
}

export class PaHoyInfraStack extends cdk.Stack {
  public readonly networking: PaHoyNetworkingConstruct;
  public readonly database: PaHoyDatabaseConstruct;
  public readonly auth: PaHoyAuthConstruct;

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

    // CfnOutputs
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
  }
}
