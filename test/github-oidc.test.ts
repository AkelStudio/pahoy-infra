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
                'token.actions.githubusercontent.com:sub': 'repo:test-org*/test-repo*:*',
              }),
            }),
          }),
        ]),
      }),
    });
  });

  test('deploy role has S3 permissions for EB bucket', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 's3:*',
            Effect: 'Allow',
          }),
        ]),
      },
    });
  });

  describe('default branch pattern', () => {
    test('uses wildcard pattern when githubBranchPattern is not specified', () => {
      // The construct uses a wildcard pattern: repo:<org>*/<repo>*:*
      // This allows any branch/tag/event to assume the role
      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Condition: Match.objectLike({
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
