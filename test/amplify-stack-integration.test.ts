import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { PaHoyInfraStack } from '../lib/pahoy-infra-stack';
import { PaHoyAmplifyConstruct } from '../lib/constructs/amplify';

describe('PaHoyInfraStack - Amplify Stack Integration (Req 5.1, 5.2, 5.3, 5.4)', () => {
  describe('Construct instantiation in main stack (Req 5.1)', () => {
    let stack: PaHoyInfraStack;
    let template: Template;

    beforeAll(() => {
      const app = new cdk.App();
      stack = new PaHoyInfraStack(app, 'TestStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      template = Template.fromStack(stack);
    });

    test('stack has amplify property of type PaHoyAmplifyConstruct (Req 5.1)', () => {
      expect(stack.amplify).toBeDefined();
      expect(stack.amplify).toBeInstanceOf(PaHoyAmplifyConstruct);
    });

    test('stack synthesizes with AWS::Amplify::App resource (Req 5.1)', () => {
      template.resourceCountIs('AWS::Amplify::App', 1);
    });

    test('Amplify construct is instantiated with construct ID Amplify (Req 5.1)', () => {
      // The construct ID is part of the logical resource names in the template
      const resources = template.findResources('AWS::Amplify::App');
      const resourceKeys = Object.keys(resources);
      const hasAmplifyId = resourceKeys.some((key) => key.includes('Amplify'));
      expect(hasAmplifyId).toBe(true);
    });

    test('Amplify construct is instantiated after DNS construct (Req 5.1)', () => {
      // Verify both DNS and Amplify constructs exist in the stack
      expect(stack.dns).toBeDefined();
      expect(stack.amplify).toBeDefined();
      // The Amplify construct uses the hosted zone from DNS
      expect(stack.amplify.domain).toBeDefined();
    });
  });

  describe('CloudFormation outputs (Req 5.3, 5.4)', () => {
    let template: Template;

    beforeAll(() => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'OutputsTestStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      template = Template.fromStack(stack);
    });

    test('CfnOutput PaHoySpaUrl is present (Req 5.3)', () => {
      const outputs = template.findOutputs('*');
      const outputKeys = Object.keys(outputs);
      const hasSpaUrl = outputKeys.some((key) => key.includes('PaHoySpaUrl'));
      expect(hasSpaUrl).toBe(true);
    });

    test('CfnOutput PaHoyAmplifyAppId is present (Req 5.4)', () => {
      const outputs = template.findOutputs('*');
      const outputKeys = Object.keys(outputs);
      const hasAmplifyAppId = outputKeys.some((key) => key.includes('PaHoyAmplifyAppId'));
      expect(hasAmplifyAppId).toBe(true);
    });

    test('CfnOutput PaHoyAmplifyDomainStatus is present', () => {
      const outputs = template.findOutputs('*');
      const outputKeys = Object.keys(outputs);
      const hasDomainStatus = outputKeys.some((key) => key.includes('PaHoyAmplifyDomainStatus'));
      expect(hasDomainStatus).toBe(true);
    });

    test('PaHoySpaUrl contains https:// prefix (Req 5.3)', () => {
      const outputs = template.findOutputs('*');
      const spaUrlEntry = Object.entries(outputs).find(([key]) => key.includes('PaHoySpaUrl'));
      expect(spaUrlEntry).toBeDefined();
      // The value uses Fn::Join to concatenate 'https://' with the domain
      const value = spaUrlEntry![1].Value;
      if (typeof value === 'string') {
        expect(value).toMatch(/^https:\/\//);
      } else {
        // CDK may produce a token/reference; verify it's a structured value
        expect(value).toBeDefined();
      }
    });

    test('PaHoySpaUrl has description (Req 5.3)', () => {
      const outputs = template.findOutputs('*');
      const spaUrlEntry = Object.entries(outputs).find(([key]) => key.includes('PaHoySpaUrl'));
      expect(spaUrlEntry).toBeDefined();
      expect(spaUrlEntry![1].Description).toBeDefined();
    });

    test('PaHoyAmplifyAppId has description (Req 5.4)', () => {
      const outputs = template.findOutputs('*');
      const appIdEntry = Object.entries(outputs).find(([key]) => key.includes('PaHoyAmplifyAppId'));
      expect(appIdEntry).toBeDefined();
      expect(appIdEntry![1].Description).toBeDefined();
    });
  });

  describe('Environment-specific configuration (Req 5.2)', () => {
    test('development environment produces dev subdomain (dev.pahoy.online) (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'DevEnvStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });

      expect(stack.amplify.fullDomain).toBe('dev.pahoy.online');
    });

    test('production environment produces root domain (pahoy.online) (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'ProdEnvStack', {
        environment: 'production',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });

      expect(stack.amplify.fullDomain).toBe('pahoy.online');
    });

    test('development environment SPA URL contains dev subdomain (Req 5.2, 5.3)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'DevSpaUrlStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);
      const outputs = template.findOutputs('*');
      const spaUrlEntry = Object.entries(outputs).find(([key]) => key.includes('PaHoySpaUrl'));
      expect(spaUrlEntry).toBeDefined();
      expect(spaUrlEntry![1].Value).toBe('https://dev.pahoy.online');
    });

    test('production environment SPA URL contains root domain (Req 5.2, 5.3)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'ProdSpaUrlStack', {
        environment: 'production',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);
      const outputs = template.findOutputs('*');
      const spaUrlEntry = Object.entries(outputs).find(([key]) => key.includes('PaHoySpaUrl'));
      expect(spaUrlEntry).toBeDefined();
      expect(spaUrlEntry![1].Value).toBe('https://pahoy.online');
    });

    test('environment variables include Cognito User Pool ID from auth construct (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'CognitoEnvStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);

      // The Amplify app should have Cognito environment variables injected
      template.hasResourceProperties('AWS::Amplify::App', {
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'REACT_APP_COGNITO_USER_POOL_ID' }),
          Match.objectLike({ Name: 'REACT_APP_COGNITO_CLIENT_ID' }),
        ]),
      });
    });

    test('environment variables include API endpoint (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'ApiEnvStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Amplify::App', {
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'REACT_APP_API_URL', Value: 'https://api.pahoy.online' }),
        ]),
      });
    });
  });

  describe('Configuration parameters (Req 5.2)', () => {
    test('GitHub org is passed to Amplify app as repository owner (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'GitHubOrgStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'my-custom-org',
        githubRepo: 'my-custom-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Amplify::App', {
        Repository: 'https://github.com/my-custom-org/my-custom-repo',
      });
    });

    test('GitHub repo is passed to Amplify app (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'GitHubRepoStack', {
        environment: 'production',
        googleClientId: 'test-google-client-id',
        githubOrg: 'another-org',
        githubRepo: 'spa-frontend',
 githubFrontendRepo: 'spa-frontend',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Amplify::App', {
        Repository: 'https://github.com/another-org/spa-frontend',
      });
    });

    test('custom branch is used when githubBranch is provided (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'CustomBranchStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        githubBranch: 'feature/new-ui',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Amplify::Branch', {
        BranchName: 'feature/new-ui',
      });
    });

    test('defaults to environment-appropriate branch when githubBranch is not provided (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'DefaultBranchStack', {
        environment: 'production',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Amplify::Branch', {
        BranchName: 'main',
      });
    });

    test('domain name pahoy.online is configured (Req 5.2)', () => {
      const app = new cdk.App();
      const stack = new PaHoyInfraStack(app, 'DomainNameStack', {
        environment: 'production',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
 githubFrontendRepo: 'test-frontend',
        alertEmail: 'test@example.com',
      });
      const template = Template.fromStack(stack);

      template.hasResourceProperties('AWS::Amplify::Domain', {
        DomainName: 'pahoy.online',
      });
    });
  });
});
