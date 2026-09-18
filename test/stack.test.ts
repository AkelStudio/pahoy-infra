import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoyInfraStack } from '../lib/pahoy-infra-stack';

describe('PaHoyInfraStack - Integration Tests', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new PaHoyInfraStack(app, 'TestStack', {
      environment: 'development',
      githubOrg: 'test-org',
      githubRepo: 'test-repo',
      alertEmail: 'test@example.com',
    });
    template = Template.fromStack(stack);
  });

  test('stack synthesizes correctly with valid parameters', () => {
    // Verify VPC exists (from Networking construct)
    template.hasResourceProperties('AWS::EC2::VPC', {});
    // Verify RDS exists (from Database construct)
    template.hasResourceProperties('AWS::RDS::DBInstance', {});
    // Verify the Docker host and registries exist
    template.hasResourceProperties('AWS::EC2::Instance', {});
    template.resourceCountIs('AWS::ECR::Repository', 2);
  });

  test('CfnOutput PaHoyDbSecretName is present (Req 2.9)', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    const hasDbSecret = outputKeys.some((key) => key.includes('PaHoyDbSecretName'));
    expect(hasDbSecret).toBe(true);
  });

  test('CfnOutput PaHoyGitHubActionsRoleArn is present', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    expect(outputKeys.some((key) => key.includes('PaHoyGitHubActionsRoleArn'))).toBe(true);
  });

  test('backend deploy outputs are present', () => {
    const outputKeys = Object.keys(template.findOutputs('*'));
    for (const key of [
      'PaHoyApiEcrUri',
      'PaHoyGatewayEcrUri',
      'PaHoyInstanceId',
      'PaHoyInstancePublicDns',
      'PaHoyOriginDomain',
      'PaHoyMediaBucketName',
      'PaHoySsmSecretPrefix',
    ]) {
      expect(outputKeys.some((output) => output.includes(key))).toBe(true);
    }
  });

  test('Elastic Beanstalk outputs are gone', () => {
    const outputKeys = Object.keys(template.findOutputs('*'));
    expect(outputKeys.some((key) => key.includes('PaHoyEb'))).toBe(false);
  });

  test('CfnOutput PaHoyAwsRegion is present', () => {
    const outputs = template.findOutputs('*');
    const outputKeys = Object.keys(outputs);
    expect(outputKeys.some((key) => key.includes('PaHoyAwsRegion'))).toBe(true);
  });

  test('CfnOutput PaHoyApiDomainUrl points at the HTTPS API domain', () => {
    const outputs = template.findOutputs('*');
    const outputEntry = Object.entries(outputs).find(([key]) => key.includes('PaHoyApiDomainUrl'));
    expect(outputEntry).toBeDefined();
    expect(outputEntry![1].Value).toBe('https://api.pahoy.online');
  });

  test('stack includes AWS::Route53::RecordSet resources for CloudFront (A/AAAA alias records)', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Type: 'A',
    });
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Type: 'AAAA',
    });
  });
});

describe('PaHoyInfraStack - Validation', () => {
  test('throws error for invalid environment value (Req 4.3, 5.1)', () => {
    const app = new cdk.App();
    expect(() => {
      new PaHoyInfraStack(app, 'TestStack', {
        environment: 'staging' as any,
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
        alertEmail: 'test@example.com',
      });
    }).toThrow(/Valor de environment inválido/);
  });

  test('throws error for empty githubOrg', () => {
    const app = new cdk.App();
    expect(() => {
      new PaHoyInfraStack(app, 'TestStack', {
        environment: 'development',
        githubOrg: '',
        githubRepo: 'test-repo',
        alertEmail: 'test@example.com',
      });
    }).toThrow(/githubOrg es requerido/);
  });

  test('throws error for empty githubRepo', () => {
    const app = new cdk.App();
    expect(() => {
      new PaHoyInfraStack(app, 'TestStack', {
        environment: 'development',
        githubOrg: 'test-org',
        githubRepo: '',
        alertEmail: 'test@example.com',
      });
    }).toThrow(/githubRepo es requerido/);
  });
});
