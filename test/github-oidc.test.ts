import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PaHoyGitHubOidcConstruct } from '../lib/constructs/github-oidc';

describe('PaHoyGitHubOidcConstruct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-1' },
    });

    new PaHoyGitHubOidcConstruct(stack, 'GitHubOidc', {
      githubOrg: 'test-org',
      githubRepo: 'test-repo',
      ecrRepositoryArns: [
        'arn:aws:ecr:us-east-1:123456789012:repository/pahoy-api',
        'arn:aws:ecr:us-east-1:123456789012:repository/pahoy-gateway',
      ],
      instanceArn: 'arn:aws:ec2:us-east-1:123456789012:instance/i-0123456789abcdef0',
    });

    template = Template.fromStack(stack);
  });

  test('OIDC provider exists with correct URL and client IDs', () => {
    template.hasResourceProperties('Custom::AWSCDKOpenIdConnectProvider', {
      Url: 'https://token.actions.githubusercontent.com',
      ClientIDList: ['sts.amazonaws.com'],
    });
  });

  test('deploy role trust policy references the OIDC provider with Federated principal', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'sts:AssumeRoleWithWebIdentity',
            Principal: Match.objectLike({
              Federated: Match.anyValue(),
            }),
          }),
        ]),
      }),
    });
  });

  test('deploy role trust policy pins the repo + branch in both subject formats', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Condition: Match.objectLike({
              StringEquals: Match.objectLike({
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
              }),
              StringLike: Match.objectLike({
                'token.actions.githubusercontent.com:sub': Match.arrayWith([
                  'repo:test-org/test-repo:ref:refs/heads/main',
                  'repo:test-org@*/test-repo@*:ref:refs/heads/main',
                ]),
              }),
            }),
          }),
        ]),
      }),
    });
  });

  test('deploy role can push images to the ECR repositories', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith(['ecr:UploadLayerPart']),
            Effect: 'Allow',
          }),
        ]),
      },
    });
  });

  test('deploy role can update the host via SSM RunCommand', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'ssm:SendCommand',
            Effect: 'Allow',
            Resource: Match.arrayWith([
              Match.objectLike({ 'Fn::Join': Match.anyValue() }),
              'arn:aws:ec2:us-east-1:123456789012:instance/i-0123456789abcdef0',
            ]),
          }),
        ]),
      },
    });
  });

  test('deploy role no longer carries Elastic Beanstalk permissions', () => {
    const policies = template.findResources('AWS::IAM::Policy');
    const serialized = JSON.stringify(policies);
    expect(serialized).not.toContain('AdministratorAccess-AWSElasticBeanstalk');
    expect(serialized).not.toContain('elasticbeanstalk');
  });

  describe('subject scoping', () => {
    test('defaults to the repo:ref subject for main in both formats', () => {
      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Condition: Match.objectLike({
                StringLike: Match.objectLike({
                  'token.actions.githubusercontent.com:sub': Match.arrayWith([
                    'repo:test-org/test-repo:ref:refs/heads/main',
                    'repo:test-org@*/test-repo@*:ref:refs/heads/main',
                  ]),
                }),
              }),
            }),
          ]),
        }),
      });
    });

    test('uses a StringLike condition when githubSubject contains a wildcard', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'WildcardStack', {
        env: { account: '123456789012', region: 'us-east-1' },
      });
      new PaHoyGitHubOidcConstruct(stack, 'GitHubOidc', {
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
        githubSubject: 'repo:test-org*/test-repo*:*',
        ecrRepositoryArns: [
          'arn:aws:ecr:us-east-1:123456789012:repository/pahoy-api',
        ],
        instanceArn: 'arn:aws:ec2:us-east-1:123456789012:instance/i-0123456789abcdef0',
      });
      const wildcard = Template.fromStack(stack);
      wildcard.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Condition: Match.objectLike({
                StringEquals: Match.objectLike({
                  'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                }),
                StringLike: Match.objectLike({
                  'token.actions.githubusercontent.com:sub': 'repo:test-org*/test-repo*:*',
                }),
              }),
            }),
          ]),
        }),
      });
    });
  });
});
