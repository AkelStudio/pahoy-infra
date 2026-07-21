import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';

export interface PaHoyAuthProps {
  readonly environment: 'development' | 'production';
  readonly googleClientId: string;
  readonly googleClientSecret: cdk.SecretValue;
  readonly callbackUrls?: string[];
  readonly logoutUrls?: string[];
}

export class PaHoyAuthConstruct extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;
  public readonly domain: cognito.UserPoolDomain;

  constructor(scope: Construct, id: string, props: PaHoyAuthProps) {
    super(scope, id);

    const isDevelopment = props.environment === 'development';

    const callbackUrls = props.callbackUrls ?? ['http://localhost:3000/'];
    const logoutUrls = props.logoutUrls ?? ['http://localhost:3000/'];

    // User Pool
    this.userPool = new cognito.UserPool(this, 'PaHoyUserPool', {
      userPoolName: 'pahoy-user-pool',
      selfSignUpEnabled: true,
      signInAliases: {
        email: true,
        username: false,
      },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      autoVerify: {
        email: true,
      },
      mfa: cognito.Mfa.OPTIONAL,
      mfaSecondFactor: {
        sms: false,
        otp: true,
      },
      removalPolicy: isDevelopment
        ? cdk.RemovalPolicy.DESTROY
        : cdk.RemovalPolicy.RETAIN,
    });

    // Cognito Domain
    this.domain = this.userPool.addDomain('PaHoyDomain', {
      cognitoDomain: {
        domainPrefix: 'pahoy-auth-login',
      },
    });

    // Google Identity Provider
    const googleProvider = new cognito.UserPoolIdentityProviderGoogle(
      this,
      'PaHoyGoogleProvider',
      {
        userPool: this.userPool,
        clientId: props.googleClientId,
        clientSecretValue: props.googleClientSecret,
        attributeMapping: {
          email: cognito.ProviderAttribute.GOOGLE_EMAIL,
          givenName: cognito.ProviderAttribute.GOOGLE_GIVEN_NAME,
          familyName: cognito.ProviderAttribute.GOOGLE_FAMILY_NAME,
        },
      },
    );

    // User Pool Client
    this.userPoolClient = this.userPool.addClient('PaHoyUserPoolClient', {
      generateSecret: false,
      supportedIdentityProviders: [
        cognito.UserPoolClientIdentityProvider.COGNITO,
        cognito.UserPoolClientIdentityProvider.GOOGLE,
      ],
      oAuth: {
        flows: {
          authorizationCodeGrant: true,
        },
        scopes: [
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls,
        logoutUrls,
      },
    });

    // Explicit dependency: client must wait for Google provider
    this.userPoolClient.node.addDependency(googleProvider);
  }
}
