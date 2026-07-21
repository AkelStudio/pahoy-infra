import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PaHoyElasticBeanstalkConstruct } from '../lib/constructs/elastic-beanstalk';

describe('PaHoyElasticBeanstalkConstruct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');

    const vpc = new ec2.Vpc(stack, 'TestVpc', { maxAzs: 2 });
    const dbSecurityGroup = new ec2.SecurityGroup(stack, 'DbSg', { vpc });
    const dbSecret = new secretsmanager.Secret(stack, 'DbSecret');

    new PaHoyElasticBeanstalkConstruct(stack, 'EB', {
      vpc,
      dbSecurityGroup,
      dbSecret,
    });

    template = Template.fromStack(stack);
  });

  test('EB Application exists with application name pahoy-app', () => {
    template.hasResourceProperties('AWS::ElasticBeanstalk::Application', {
      ApplicationName: 'pahoy-app',
    });
  });

  test('EB Environment exists with correct application name', () => {
    template.hasResourceProperties('AWS::ElasticBeanstalk::Environment', {
      ApplicationName: 'pahoy-app',
    });
  });

  test('Security group ingress rule on port 5432 exists', () => {
    template.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
      IpProtocol: 'tcp',
      FromPort: 5432,
      ToPort: 5432,
    });
  });

  test('Instance role has AWSElasticBeanstalkWebTier managed policy', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      ManagedPolicyArns: Match.arrayWith([
        Match.objectLike({
          'Fn::Join': Match.arrayWith([
            Match.arrayWith([
              Match.stringLikeRegexp('.*AWSElasticBeanstalkWebTier'),
            ]),
          ]),
        }),
      ]),
    });
  });

  test('Instance role has AWSElasticBeanstalkWorkerTier managed policy', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      ManagedPolicyArns: Match.arrayWith([
        Match.objectLike({
          'Fn::Join': Match.arrayWith([
            Match.arrayWith([
              Match.stringLikeRegexp('.*AWSElasticBeanstalkWorkerTier'),
            ]),
          ]),
        }),
      ]),
    });
  });

  test('Instance role has inline policy with secretsmanager:GetSecretValue', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(['secretsmanager:GetSecretValue']),
            Effect: 'Allow',
          }),
        ]),
      },
    });
  });

  test('Instance Profile exists', () => {
    template.hasResourceProperties('AWS::IAM::InstanceProfile', {
      Roles: Match.anyValue(),
    });
  });

  test('Service role has AWSElasticBeanstalkEnhancedHealth managed policy', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      ManagedPolicyArns: Match.arrayWith([
        Match.objectLike({
          'Fn::Join': Match.arrayWith([
            Match.arrayWith([
              Match.stringLikeRegexp('.*AWSElasticBeanstalkEnhancedHealth'),
            ]),
          ]),
        }),
      ]),
    });
  });

  test('Service role has AWSElasticBeanstalkManagedUpdatesCustomerRolePolicy managed policy', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      ManagedPolicyArns: Match.arrayWith([
        Match.objectLike({
          'Fn::Join': Match.arrayWith([
            Match.arrayWith([
              Match.stringLikeRegexp('.*AWSElasticBeanstalkManagedUpdatesCustomerRolePolicy'),
            ]),
          ]),
        }),
      ]),
    });
  });

  test('Environment uses t3.micro instance type and SingleInstance environment type', () => {
    template.hasResourceProperties('AWS::ElasticBeanstalk::Environment', {
      OptionSettings: Match.arrayWith([
        Match.objectLike({
          Namespace: 'aws:autoscaling:launchconfiguration',
          OptionName: 'InstanceType',
          Value: 't3.micro',
        }),
        Match.objectLike({
          Namespace: 'aws:elasticbeanstalk:environment',
          OptionName: 'EnvironmentType',
          Value: 'SingleInstance',
        }),
      ]),
    });
  });
});
