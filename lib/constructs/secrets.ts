import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as customResources from 'aws-cdk-lib/custom-resources';
import { Construct } from 'constructs';

export interface PaHoySecretsProps {
  /** Media bucket the generated IAM user is scoped to. */
  readonly bucket: s3.IBucket;
  /** SSM parameter path prefix (default: '/pahoy/dev'). */
  readonly ssmPrefix?: string;
}

/**
 * PaHoySecretsConstruct — S3 credentials for the backend (infra-only).
 *
 * The backend reads S3 keys from the environment; to avoid a code change we
 * create a dedicated IAM user scoped to the media bucket, then store its access
 * key pair in SSM **SecureStrings** so the instance user-data can inject them
 * into the compose `.env` at boot (decision D2/D4). No backend secret is ever
 * written into the synthesized CloudFormation template.
 *
 * CloudFormation's `AWS::SSM::Parameter` only supports the `String` and
 * `StringList` types, so the SecureStrings cannot be created declaratively.
 * A custom resource calls `SSM.PutParameter` with `Type=SecureString` instead
 * (the value is passed as an intrinsic reference, never inlined).
 */
export class PaHoySecretsConstruct extends Construct {
  public readonly s3User: iam.User;
  public readonly accessKey: iam.CfnAccessKey;
  public readonly accessKeyIdParameter: customResources.AwsCustomResource;
  public readonly secretAccessKeyParameter: customResources.AwsCustomResource;

  constructor(scope: Construct, id: string, props: PaHoySecretsProps) {
    super(scope, id);

    const prefix = props.ssmPrefix ?? '/pahoy/dev';

    this.s3User = new iam.User(this, 'S3AccessUser', {
      userName: 'pahoy-s3-media',
    });

    // Scoped to the media bucket only: list/locate the bucket, mutate objects.
    this.s3User.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:GetBucketLocation', 's3:ListBucket'],
        resources: [props.bucket.bucketArn],
      }),
    );
    this.s3User.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
        resources: [`${props.bucket.bucketArn}/*`],
      }),
    );

    this.accessKey = new iam.CfnAccessKey(this, 'S3AccessKey', {
      userName: this.s3User.userName,
    });

    const stack = cdk.Stack.of(this);
    const parameterArn = `arn:${stack.partition}:ssm:${stack.region}:${stack.account}:parameter${prefix}/*`;

    const secureString = (
      id: string,
      name: string,
      value: string,
    ): customResources.AwsCustomResource =>
      new customResources.AwsCustomResource(this, id, {
        installLatestAwsSdk: false,
        onCreate: {
          service: 'SSM',
          action: 'putParameter',
          parameters: {
            Name: name,
            Value: value,
            Type: 'SecureString',
            Overwrite: true,
          },
          physicalResourceId: customResources.PhysicalResourceId.of(name),
        },
        onUpdate: {
          service: 'SSM',
          action: 'putParameter',
          parameters: {
            Name: name,
            Value: value,
            Type: 'SecureString',
            Overwrite: true,
          },
        },
        policy: customResources.AwsCustomResourcePolicy.fromStatements([
          new iam.PolicyStatement({
            actions: ['ssm:PutParameter'],
            resources: [parameterArn],
          }),
        ]),
      });

    this.accessKeyIdParameter = secureString(
      'S3AccessKeyIdParameter',
      `${prefix}/s3-access-key-id`,
      this.accessKey.ref,
    );

    this.secretAccessKeyParameter = secureString(
      'S3SecretAccessKeyParameter',
      `${prefix}/s3-secret-access-key`,
      this.accessKey.attrSecretAccessKey,
    );

    cdk.Tags.of(this).add('Project', 'PaHoy');
    cdk.Tags.of(this).add('Component', 'Secrets');
  }
}
