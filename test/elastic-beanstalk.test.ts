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

  test('Environment uses t4g.micro instance type and SingleInstance environment type', () => {
    template.hasResourceProperties('AWS::ElasticBeanstalk::Environment', {
      OptionSettings: Match.arrayWith([
        Match.objectLike({
          Namespace: 'aws:autoscaling:launchconfiguration',
          OptionName: 'InstanceType',
          Value: 't4g.micro',
        }),
        Match.objectLike({
          Namespace: 'aws:elasticbeanstalk:environment',
          OptionName: 'EnvironmentType',
          Value: 'SingleInstance',
        }),
      ]),
    });
  });

  test('All 8 existing option settings are preserved in EB Environment (Req 3.1, 3.2, 3.3, 3.4)', () => {
    // **Validates: Requirements 3.1, 3.2, 3.3, 3.4**
    // Preservation property: verifies ALL existing option settings remain present.
    // This test must PASS on unfixed code to serve as a regression guard.
    template.hasResourceProperties('AWS::ElasticBeanstalk::Environment', {
      OptionSettings: Match.arrayWith([
        Match.objectLike({
          Namespace: 'aws:ec2:vpc',
          OptionName: 'VPCId',
          Value: Match.anyValue(),
        }),
        Match.objectLike({
          Namespace: 'aws:ec2:vpc',
          OptionName: 'Subnets',
          Value: Match.anyValue(),
        }),
        Match.objectLike({
          Namespace: 'aws:ec2:vpc',
          OptionName: 'AssociatePublicIpAddress',
          Value: 'true',
        }),
        Match.objectLike({
          Namespace: 'aws:autoscaling:launchconfiguration',
          OptionName: 'IamInstanceProfile',
          Value: Match.anyValue(),
        }),
        Match.objectLike({
          Namespace: 'aws:autoscaling:launchconfiguration',
          OptionName: 'SecurityGroups',
          Value: Match.anyValue(),
        }),
        Match.objectLike({
          Namespace: 'aws:autoscaling:launchconfiguration',
          OptionName: 'InstanceType',
          Value: 't4g.micro',
        }),
        Match.objectLike({
          Namespace: 'aws:elasticbeanstalk:environment',
          OptionName: 'EnvironmentType',
          Value: 'SingleInstance',
        }),
        Match.objectLike({
          Namespace: 'aws:elasticbeanstalk:environment',
          OptionName: 'ServiceRole',
          Value: Match.anyValue(),
        }),
      ]),
    });
  });

  test('Environment contains WSGIPath option setting for Python container (Req 1.1, 2.1)', () => {
    // **Validates: Requirements 1.1, 2.1**
    // Bug condition exploration: verifies the CfnEnvironment includes WSGIPath.
    // On unfixed code this test is EXPECTED TO FAIL, confirming the bug exists.
    template.hasResourceProperties('AWS::ElasticBeanstalk::Environment', {
      OptionSettings: Match.arrayWith([
        Match.objectLike({
          Namespace: 'aws:elasticbeanstalk:container:python',
          OptionName: 'WSGIPath',
          Value: 'pahoy.wsgi:application',
        }),
      ]),
    });
  });
});
