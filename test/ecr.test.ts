import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PaHoyEcrConstruct } from '../lib/constructs/ecr';

describe('PaHoyEcrConstruct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-1' },
    });
    new PaHoyEcrConstruct(stack, 'TestEcr', { environment: 'development' });
    template = Template.fromStack(stack);
  });

  test('creates the two service repositories', () => {
    template.resourceCountIs('AWS::ECR::Repository', 2);
    template.hasResourceProperties('AWS::ECR::Repository', {
      RepositoryName: 'pahoy-api',
    });
    template.hasResourceProperties('AWS::ECR::Repository', {
      RepositoryName: 'pahoy-gateway',
    });
  });

  test('enables image scanning on push', () => {
    template.hasResourceProperties('AWS::ECR::Repository', {
      ImageScanningConfiguration: { ScanOnPush: true },
    });
  });

  test('keeps only the last five images via a lifecycle rule', () => {
    template.hasResourceProperties('AWS::ECR::Repository', {
      LifecyclePolicy: Match.objectLike({
        LifecyclePolicyText: Match.stringLikeRegexp('.*countNumber.*5.*'),
      }),
    });
  });

  test('repositories are destroyed with the development stack', () => {
    template.hasResource('AWS::ECR::Repository', {
      DeletionPolicy: 'Delete',
    });
  });
});
