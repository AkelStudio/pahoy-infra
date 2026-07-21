import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoyInfraStack } from '../lib/pahoy-infra-stack';

describe('PaHoyInfraStack - Integration Tests', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new PaHoyInfraStack(app, 'TestStack', {
      environment: 'development',
      googleClientId: 'test-google-client-id',
      githubOrg: 'test-org',
      githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
      alertEmail: 'test@example.com',
    });
    template = Template.fromStack(stack);
  });

  test('stack synthesizes correctly with valid parameters', () => {
    // Verify VPC exists (from Networking construct)
    template.hasResourceProperties('AWS::EC2::VPC', {});
    // Verify RDS exists (from Database construct)
    template.hasResourceProperties('AWS::RDS::DBInstance', {});
    // Verify Cognito User Pool exists (from Auth construct)
    template.hasResourceProperties('AWS::Cognito::UserPool', {});
  });

  test('CfnOutput PaHoyDbSecretName is present (Req 2.9)', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    const hasDbSecret = outputKeys.some((key) => key.includes('PaHoyDbSecretName'));
    expect(hasDbSecret).toBe(true);
  });

  test('CfnOutput PaHoyUserPoolId is present (Req 2.10)', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    const hasUserPoolId = outputKeys.some((key) => key.includes('PaHoyUserPoolId'));
    expect(hasUserPoolId).toBe(true);
  });

  test('CfnOutput PaHoyUserPoolClientId is present (Req 3.14)', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    const hasClientId = outputKeys.some((key) => key.includes('PaHoyUserPoolClientId'));
    expect(hasClientId).toBe(true);
  });

  test('CfnOutput PaHoyLoginDomainUrl is present (Req 3.15)', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    const hasDomainUrl = outputKeys.some((key) => key.includes('PaHoyLoginDomainUrl'));
    expect(hasDomainUrl).toBe(true);
  });

  test('all four CfnOutputs are present (Req 3.13)', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    expect(outputKeys.some((key) => key.includes('PaHoyDbSecretName'))).toBe(true);
    expect(outputKeys.some((key) => key.includes('PaHoyUserPoolId'))).toBe(true);
    expect(outputKeys.some((key) => key.includes('PaHoyUserPoolClientId'))).toBe(true);
    expect(outputKeys.some((key) => key.includes('PaHoyLoginDomainUrl'))).toBe(true);
  });

  test('CfnOutput PaHoyGitHubActionsRoleArn is present', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    expect(outputKeys.some((key) => key.includes('PaHoyGitHubActionsRoleArn'))).toBe(true);
  });

  test('CfnOutput PaHoyEbApplicationName is present', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    expect(outputKeys.some((key) => key.includes('PaHoyEbApplicationName'))).toBe(true);
  });

  test('CfnOutput PaHoyEbEnvironmentName is present', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    expect(outputKeys.some((key) => key.includes('PaHoyEbEnvironmentName'))).toBe(true);
  });

  test('CfnOutput PaHoyAwsRegion is present', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    expect(outputKeys.some((key) => key.includes('PaHoyAwsRegion'))).toBe(true);
  });

  test('CfnOutput PaHoyApiDomainUrl is present (Req 3.1)', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    expect(outputKeys.some((key) => key.includes('PaHoyApiDomainUrl'))).toBe(true);
  });

  test('CfnOutput PaHoyApiDomainUrl has value api.pahoy.online (Req 3.3)', () => {
    const outputs = template.findOutputs('*');
    const outputEntry = Object.entries(outputs).find(([key]) => key.includes('PaHoyApiDomainUrl'));
    expect(outputEntry).toBeDefined();
    expect(outputEntry![1].Value).toBe('api.pahoy.online');
  });

  test('stack includes AWS::Route53::RecordSet resource (DNS construct integration)', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Type: 'CNAME',
    });
  });
});

describe('PaHoyInfraStack - Validation', () => {
  test('throws error for invalid environment value (Req 4.3, 5.1)', () => {
    const app = new cdk.App();
    expect(() => {
      new PaHoyInfraStack(app, 'TestStack', {
        environment: 'staging' as any,
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
    }).toThrow(/Valor de environment inválido/);
  });

  test('throws error for empty googleClientId (Req 4.3)', () => {
    const app = new cdk.App();
    expect(() => {
      new PaHoyInfraStack(app, 'TestStack', {
        environment: 'development',
        googleClientId: '',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
    }).toThrow(/googleClientId es requerido/);
  });

  test('throws error for whitespace-only googleClientId (Req 4.3)', () => {
    const app = new cdk.App();
    expect(() => {
      new PaHoyInfraStack(app, 'TestStack', {
        environment: 'development',
        googleClientId: '   ',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
    }).toThrow(/googleClientId es requerido/);
  });

  test('throws error for empty githubOrg', () => {
    const app = new cdk.App();
    expect(() => {
      new PaHoyInfraStack(app, 'TestStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: '',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
    }).toThrow(/githubOrg es requerido/);
  });

  test('throws error for empty githubRepo', () => {
    const app = new cdk.App();
    expect(() => {
      new PaHoyInfraStack(app, 'TestStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: '',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
    }).toThrow(/githubRepo es requerido/);
  });
});
