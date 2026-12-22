import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

export interface PaHoyDatabaseProps {
  readonly vpc: ec2.IVpc;
  readonly environment: 'development' | 'production';
}

export class PaHoyDatabaseConstruct extends Construct {
  public readonly instance: rds.DatabaseInstance;
  public readonly secret: secretsmanager.ISecret | undefined;

  constructor(scope: Construct, id: string, props: PaHoyDatabaseProps) {
    super(scope, id);

    const isDevelopment = props.environment === 'development';

    this.instance = new rds.DatabaseInstance(this, 'PaHoyDatabase', {
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_18_3,
      }),
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T4G,
        ec2.InstanceSize.MICRO,
      ),
      vpc: props.vpc,
      vpcSubnets: {
        subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
      },
      databaseName: 'pahoy',
      allocatedStorage: 20,
      storageType: rds.StorageType.GP3,
      storageEncrypted: true,
      maxAllocatedStorage: 20,
      multiAz: false,
      credentials: rds.Credentials.fromGeneratedSecret('pahoy_admin', {
        secretName: 'PaHoyDbCredentials',
      }),
      backupRetention: isDevelopment
        ? cdk.Duration.days(0)
        : cdk.Duration.days(7),
      removalPolicy: isDevelopment
        ? cdk.RemovalPolicy.DESTROY
        : cdk.RemovalPolicy.RETAIN,
    });

    this.secret = this.instance.secret;
  }
}
