import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { PaHoyAmplifyConstruct } from '../lib/constructs/amplify';

function createTestStack() {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
    hostedZoneId: 'Z028586932K1LAHMW95VE',
    zoneName: 'pahoy.online',
  });
  return { app, stack, hostedZone };
}

describe('Amplify Compliance Tests (Req 8.4, 8.5)', () => {
  let template: Template;

  beforeAll(() => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      alertEmail: 'alerts@pahoy.online',
    });
    template = Template.fromStack(stack);
  });

  describe('IAM Least Privilege (Req 8.4)', () => {
    test('Amplify service role trust policy only allows amplify.amazonaws.com to assume it', () => {
      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Action: 'sts:AssumeRole',
              Effect: 'Allow',
              Principal: Match.objectLike({
                Service: 'amplify.amazonaws.com',
              }),
            }),
          ]),
        }),
      });
    });

    test('S3 permissions are scoped to amplify-* buckets only', () => {
      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Sid: 'AmplifyS3ArtifactAccess',
              Effect: 'Allow',
              Action: Match.arrayWith([
                's3:GetObject',
                's3:PutObject',
                's3:ListBucket',
              ]),
              Resource: Match.arrayWith([
                Match.objectLike({
                  'Fn::Join': Match.arrayWith([
                    Match.arrayWith([
                      Match.stringLikeRegexp('.*:s3:::amplify-\\*'),
                    ]),
                  ]),
                }),
              ]),
            }),
          ]),
        }),
      });
    });

    test('Route 53 permissions are scoped to the specific hosted zone ARN', () => {
      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Sid: 'AmplifyRoute53Access',
              Effect: 'Allow',
              Action: ['route53:ChangeResourceRecordSets', 'route53:ListResourceRecordSets'],
              Resource: 'arn:aws:route53:::hostedzone/Z028586932K1LAHMW95VE',
            }),
          ]),
        }),
      });
    });

    test('IAM policies use only specific actions (no wildcard actions)', () => {
      const policyResources = template.findResources('AWS::IAM::Policy');
      for (const [logicalId, resource] of Object.entries(policyResources)) {
        const statements = (resource as any).Properties?.PolicyDocument?.Statement || [];
        for (const statement of statements) {
          const actions = Array.isArray(statement.Action) ? statement.Action : [statement.Action];
          for (const action of actions) {
            expect(action).not.toBe('*');
          }
        }
      }
    });

    test('Secrets Manager access is scoped to the specific secret', () => {
      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Effect: 'Allow',
              Action: 'secretsmanager:GetSecretValue',
              Resource: Match.objectLike({
                'Fn::Join': Match.anyValue(),
              }),
            }),
          ]),
        }),
      });

      // Also verify the resource ARN contains the secret name pattern
      const policies = template.findResources('AWS::IAM::Policy');
      const policyEntries = Object.values(policies);
      let foundSecretsManagerStatement = false;
      for (const policy of policyEntries) {
        const statements = (policy as any).Properties?.PolicyDocument?.Statement || [];
        for (const stmt of statements) {
          if (stmt.Action === 'secretsmanager:GetSecretValue') {
            foundSecretsManagerStatement = true;
            // Verify the resource uses Fn::Join which contains the secret name
            expect(stmt.Resource).toHaveProperty('Fn::Join');
            const joinParts = stmt.Resource['Fn::Join'][1];
            const joinedStr = joinParts.join('');
            expect(joinedStr).toContain('PaHoyGitHubToken');
          }
        }
      }
      expect(foundSecretsManagerStatement).toBe(true);
    });
  });

  describe('Secure Resource Configuration (Req 8.4)', () => {
    test('no IAM policies use Resource: * except ACM (which requires it)', () => {
      const policyResources = template.findResources('AWS::IAM::Policy');
      for (const [logicalId, resource] of Object.entries(policyResources)) {
        const statements = (resource as any).Properties?.PolicyDocument?.Statement || [];
        for (const statement of statements) {
          const resources = Array.isArray(statement.Resource) ? statement.Resource : [statement.Resource];
          for (const res of resources) {
            if (res === '*') {
              // Only ACM statements are allowed to use Resource: *
              const actions = Array.isArray(statement.Action) ? statement.Action : [statement.Action];
              const isAcm = actions.every((a: string) => a.startsWith('acm:'));
              expect(isAcm).toBe(true);
            }
          }
        }
      }
    });

    test('Amplify app has a proper IAM service role attached', () => {
      template.hasResourceProperties('AWS::Amplify::App', {
        IAMServiceRole: Match.anyValue(),
      });
    });

    test('SNS topic for notifications is created', () => {
      template.resourceCountIs('AWS::SNS::Topic', 1);
    });

    test('EventBridge rule captures only FAILED build status', () => {
      template.hasResourceProperties('AWS::Events::Rule', {
        EventPattern: Match.objectLike({
          source: ['aws.amplify'],
          'detail-type': ['Amplify Deployment Status Change'],
          detail: {
            jobStatus: ['FAILED'],
          },
        }),
      });
    });
  });

  describe('Security Best Practices (Req 8.5)', () => {
    test('resource tagging is applied (Project, Component, Environment)', () => {
      // Check that the Amplify App resource has the Project tag
      template.hasResourceProperties('AWS::Amplify::App', {
        Tags: Match.arrayWith([
          Match.objectLike({ Key: 'Project', Value: 'PaHoy' }),
        ]),
      });

      // Check tags on SNS Topic for Component and Environment tags
      // Tags propagate via cdk.Tags.of() to child resources
      const allResources = template.toJSON().Resources;
      const taggedResources = Object.values(allResources).filter(
        (r: any) => r.Properties?.Tags && Array.isArray(r.Properties.Tags)
      );
      // At least one resource should have each of the required tags
      const allTags = taggedResources.flatMap((r: any) => r.Properties.Tags);
      expect(allTags).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ Key: 'Project', Value: 'PaHoy' }),
          expect.objectContaining({ Key: 'Component', Value: 'Amplify-SPA' }),
          expect.objectContaining({ Key: 'Environment', Value: 'production' }),
        ])
      );
    });

    test('construct follows naming conventions (pahoy-spa-* app name)', () => {
      template.hasResourceProperties('AWS::Amplify::App', {
        Name: Match.stringLikeRegexp('^pahoy-spa-'),
      });
    });

    test('no secrets are hardcoded (OAuth token comes from Secrets Manager)', () => {
      // The OauthToken should be a dynamic reference to Secrets Manager
      template.hasResourceProperties('AWS::Amplify::App', {
        OauthToken: Match.stringLikeRegexp('\\{\\{resolve:secretsmanager:PaHoyGitHubToken.*\\}\\}'),
      });
    });

    test('domain verification metadata provides troubleshooting info', () => {
      const { stack, hostedZone } = createTestStack();
      const construct = new PaHoyAmplifyConstruct(stack, 'MetaAmplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });

      const metadata = construct.node.metadata;
      const domainInfo = metadata.find(m => m.type === 'domain-verification-info');
      expect(domainInfo).toBeDefined();
      expect(domainInfo!.data).toHaveProperty('troubleshooting');
      expect(domainInfo!.data.troubleshooting).toContain('domain verification');
    });
  });
});
