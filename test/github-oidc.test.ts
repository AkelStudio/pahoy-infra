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
      ebApplicationName: 'pahoy-app',
      ebEnvironmentName: 'pahoy-env',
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

  test('deploy role trust policy has condition with sub claim matching repo pattern', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Condition: Match.objectLike({
              StringLike: Match.objectLike({
                'token.actions.githubusercontent.com:sub': 'repo:test-org/test-repo:ref:refs/heads/main',
              }),
            }),
          }),
        ]),
      }),
    });
  });

  test('deploy role has inline policy with EB actions', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith([
              'elasticbeanstalk:CreateApplicationVersion',
              'elasticbeanstalk:UpdateEnvironment',
              'elasticbeanstalk:DescribeEnvironments',
              'elasticbeanstalk:DescribeApplicationVersions',
              'elasticbeanstalk:DescribeEvents',
            ]),
            Effect: 'Allow',
          }),
        ]),
      },
    });
  });

  test('deploy role has inline policy with S3 actions', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith([
              's3:PutObject',
              's3:GetObject',
              's3:GetBucketLocation',
            ]),
            Effect: 'Allow',
          }),
        ]),
      },
    });
  });

  describe('default branch pattern', () => {
    test('uses main as default branch when githubBranchPattern is not specified', () => {
      // The construct was instantiated without githubBranchPattern,
      // so it should default to 'main'
      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Condition: Match.objectLike({
                StringLike: Match.objectLike({
                  'token.actions.githubusercontent.com:sub': 'repo:test-org/test-repo:ref:refs/heads/main',
                }),
              }),
            }),
          ]),
        }),
      });
    });
  });
});
