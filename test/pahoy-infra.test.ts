import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoyInfraStack } from '../lib/pahoy-infra-stack';

describe('PaHoyInfraStack', () => {
  test('synthesizes without errors with valid props', () => {
    const app = new cdk.App();

    const stack = new PaHoyInfraStack(app, 'TestStack', {
      environment: 'development',
      googleClientId: 'test-google-client-id',
      githubOrg: 'test-org',
      githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
      alertEmail: 'test@example.com',
    });

    const template = Template.fromStack(stack);

    // Verify key resources exist
    template.resourceCountIs('AWS::EC2::VPC', 1);
    template.resourceCountIs('AWS::RDS::DBInstance', 1);
    template.resourceCountIs('AWS::Cognito::UserPool', 1);
  });
});
