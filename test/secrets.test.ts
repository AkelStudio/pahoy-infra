import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PaHoySecretsConstruct } from '../lib/constructs/secrets';

describe('PaHoySecretsConstruct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-1' },
    });
    const bucket = new s3.Bucket(stack, 'MediaBucket');
    new PaHoySecretsConstruct(stack, 'TestSecrets', { bucket });
    template = Template.fromStack(stack);
  });

  test('creates a scoped IAM user', () => {
    template.hasResourceProperties('AWS::IAM::User', {
      UserName: 'pahoy-s3-media',
    });
  });

  test('creates an access key for the user', () => {
    template.resourceCountIs('AWS::IAM::AccessKey', 1);
  });

  test('user policy is limited to the media bucket', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(['s3:GetObject', 's3:PutObject', 's3:DeleteObject']),
            Effect: 'Allow',
          }),
        ]),
      }),
    });
  });

  test('stores both credentials as SSM SecureStrings via a custom resource', () => {
    // AWS::SSM::Parameter cannot create SecureStrings from CloudFormation, so
    // these are created by a custom resource calling SSM.PutParameter.
    template.resourceCountIs('AWS::SSM::Parameter', 0);
    template.resourceCountIs('Custom::AWS', 2);

    const customResources = Object.values(template.findResources('Custom::AWS'));
    const payloads = customResources
      .map((resource) => JSON.stringify(resource.Properties))
      .join(' ');

    expect(payloads).toContain('/pahoy/dev/s3-access-key-id');
    expect(payloads).toContain('/pahoy/dev/s3-secret-access-key');
    expect(payloads).toContain('putParameter');
    expect(payloads).toContain('SecureString');
    expect(payloads).toContain('"InstallLatestAwsSdk":false');
  });

  test('custom resource policy only allows PutParameter on the secret path', () => {
    const json = JSON.stringify(template.toJSON());
    expect(json).toContain('"ssm:PutParameter"');
    expect(json).toContain('parameter/pahoy/dev/*');
    expect(json).not.toContain('"ssm:DeleteParameter"');
  });
});
