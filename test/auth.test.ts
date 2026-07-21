import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PaHoyAuthConstruct } from '../lib/constructs/auth';

describe('PaHoyAuthConstruct - development', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    new PaHoyAuthConstruct(stack, 'TestAuth', {
      environment: 'development',
      googleClientId: 'test-google-client-id',
      googleClientSecret: cdk.SecretValue.unsafePlainText('test-secret'),
    });
    template = Template.fromStack(stack);
  });

  test('creates a User Pool named pahoy-user-pool (Req 3.1)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      UserPoolName: 'pahoy-user-pool',
    });
  });

  test('enables self sign-up (Req 3.2)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: {
        AllowAdminCreateUserOnly: false,
      },
    });
  });

  test('configures email as alias with username disabled (Req 3.3)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      UsernameAttributes: ['email'],
    });
  });

  test('configures password policy - min 8, lowercase, uppercase, digits required, symbols not required (Req 3.4)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      Policies: {
        PasswordPolicy: {
          MinimumLength: 8,
          RequireLowercase: true,
          RequireUppercase: true,
          RequireNumbers: true,
          RequireSymbols: false,
        },
      },
    });
  });

  test('enables auto-verify email (Req 3.5)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      AutoVerifiedAttributes: ['email'],
    });
  });

  test('configures MFA as OPTIONAL with TOTP only (Req 3.6)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      MfaConfiguration: 'OPTIONAL',
      EnabledMfas: ['SOFTWARE_TOKEN_MFA'],
    });
  });

  test('creates Cognito Domain with prefix pahoy-auth-login (Req 3.7)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolDomain', {
      Domain: 'pahoy-auth-login',
    });
  });

  test('creates Google Identity Provider with attribute mapping (Req 3.8)', () => {
    template.hasResourceProperties(
      'AWS::Cognito::UserPoolIdentityProvider',
      {
        ProviderName: 'Google',
        ProviderType: 'Google',
        AttributeMapping: {
          email: 'email',
          given_name: 'given_name',
          family_name: 'family_name',
        },
      },
    );
  });

  test('creates User Pool Client without secret (Req 3.9)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      GenerateSecret: false,
    });
  });

  test('User Pool Client supports COGNITO and GOOGLE providers (Req 3.10)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      SupportedIdentityProviders: ['COGNITO', 'Google'],
    });
  });

  test('User Pool Client has OAuth authorization code grant with EMAIL, OPENID, PROFILE scopes (Req 3.11)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      AllowedOAuthFlows: ['code'],
      AllowedOAuthScopes: ['email', 'openid', 'profile'],
      AllowedOAuthFlowsUserPoolClient: true,
    });
  });

  test('User Pool Client has default callback and logout URLs (Req 3.12)', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      CallbackURLs: ['http://localhost:3000/'],
      LogoutURLs: ['http://localhost:3000/'],
    });
  });

  test('User Pool Client depends on Google provider (Req 3.16)', () => {
    const clientResources = template.findResources('AWS::Cognito::UserPoolClient');
    const clientLogicalId = Object.keys(clientResources)[0];
    const client = clientResources[clientLogicalId];
    expect(client.DependsOn).toBeDefined();
    expect(client.DependsOn.length).toBeGreaterThan(0);
  });

  test('has removalPolicy DESTROY in development (Req 3.17, 5.5)', () => {
    template.hasResource('AWS::Cognito::UserPool', {
      DeletionPolicy: 'Delete',
    });
  });
});

describe('PaHoyAuthConstruct - production', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    new PaHoyAuthConstruct(stack, 'TestAuth', {
      environment: 'production',
      googleClientId: 'test-google-client-id',
      googleClientSecret: cdk.SecretValue.unsafePlainText('test-secret'),
    });
    template = Template.fromStack(stack);
  });

  test('has removalPolicy RETAIN in production (Req 5.3)', () => {
    template.hasResource('AWS::Cognito::UserPool', {
      DeletionPolicy: 'Retain',
    });
  });
});
