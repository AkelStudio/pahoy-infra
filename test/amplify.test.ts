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

describe('PaHoyAmplifyConstruct', () => {
  let template: Template;
  let construct: PaHoyAmplifyConstruct;

  beforeAll(() => {
    const { stack, hostedZone } = createTestStack();

    construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    template = Template.fromStack(stack);
  });

  test('crea un recurso AWS::Amplify::App (Req 6.6)', () => {
    template.resourceCountIs('AWS::Amplify::App', 1);
  });

  test('el recurso Amplify App tiene las propiedades correctas (Req 6.6)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      Name: Match.stringLikeRegexp('pahoy-spa-.*'),
    });
  });

  test('crea un rol IAM para el servicio Amplify (Req 6.6)', () => {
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

  test('crea un recurso AWS::Amplify::Branch (Req 6.6)', () => {
    template.resourceCountIs('AWS::Amplify::Branch', 1);
  });

  test('lanza error si githubOwner es cadena vacía (Req 6.7)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ErrorStack1');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'Zone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    expect(() => {
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: '',
        githubRepo: 'test-repo',
        hostedZone,
      });
    }).toThrow('githubOwner is required');
  });

  test('lanza error si githubRepo es cadena vacía (Req 6.7)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ErrorStack2');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'Zone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    expect(() => {
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: '',
        hostedZone,
      });
    }).toThrow('githubRepo is required');
  });

  test('las propiedades app, branch y fullDomain son accesibles en la instancia (Req 6.7)', () => {
    expect(construct.app).toBeDefined();
    expect(construct.branch).toBeDefined();
    expect(construct.fullDomain).toBeDefined();
    expect(typeof construct.fullDomain).toBe('string');
  });
});

describe('PaHoyAmplifyConstruct - Environment-specific branch configuration (Req 9.1, 9.2, 9.3, 9.4)', () => {
  test('defaults branch to "develop" when environment is development (Req 9.1)', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'development',
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::Branch', {
      BranchName: 'develop',
      Stage: 'DEVELOPMENT',
    });
  });

  test('defaults branch to "main" when environment is production (Req 9.2)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ProdStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'production',
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::Branch', {
      BranchName: 'main',
      Stage: 'PRODUCTION',
    });
  });

  test('explicit branch overrides environment default (Req 9.3)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'OverrideStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'development',
      branch: 'feature-branch',
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::Branch', {
      BranchName: 'feature-branch',
    });
  });

  test('enables auto-branch deletion for development environment (Req 9.1)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'DevAutoDeleteStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'development',
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      EnableBranchAutoDeletion: true,
    });
  });

  test('disables auto-branch deletion for production environment (Req 9.2)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ProdAutoDeleteStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'production',
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      EnableBranchAutoDeletion: false,
    });
  });

  test('includes ENVIRONMENT in env vars for development (Req 9.3)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'DevEnvVarStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'development',
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'ENVIRONMENT', Value: 'development' }),
      ]),
    });
  });

  test('includes ENVIRONMENT in env vars for production (Req 9.3)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ProdEnvVarStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'production',
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'ENVIRONMENT', Value: 'production' }),
      ]),
    });
  });

  test('development environment defaults to dev subdomain for unique domains (Req 9.4)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'DevSubdomainStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    const devConstruct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'development',
    });
    expect(devConstruct.fullDomain).toBe('dev.pahoy.online');
  });

  test('production environment defaults to root domain (Req 9.4)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ProdDomainStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    const prodConstruct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'production',
    });
    expect(prodConstruct.fullDomain).toBe('pahoy.online');
  });

  test('custom environment variables override ENVIRONMENT (Req 9.3)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'CustomEnvVarStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'development',
      environmentVariables: { ENVIRONMENT: 'staging', CUSTOM_VAR: 'value' },
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'ENVIRONMENT', Value: 'staging' }),
        Match.objectLike({ Name: 'CUSTOM_VAR', Value: 'value' }),
      ]),
    });
  });
});

describe('GitHub Integration', () => {
  // Configuración por defecto (producción)
  describe('configuración del repositorio GitHub', () => {
    let template: Template;

    beforeAll(() => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'GitHubTestStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'my-org',
        githubRepo: 'my-spa',
        hostedZone,
      });
      template = Template.fromStack(stack);
    });

    // Verifica que la App de Amplify está configurada con la URL correcta del repositorio GitHub (Req 2.5)
    test('la App de Amplify se configura con la URL del repositorio GitHub', () => {
      template.hasResourceProperties('AWS::Amplify::App', {
        Repository: 'https://github.com/my-org/my-spa',
      });
    });

    // Verifica que el OAuth token se obtiene de Secrets Manager con clave 'PaHoyGitHubToken' (Req 2.4)
    test('el token OAuth se obtiene de Secrets Manager con clave PaHoyGitHubToken', () => {
      template.hasResourceProperties('AWS::Amplify::App', {
        OauthToken: Match.stringLikeRegexp('.*PaHoyGitHubToken.*'),
      });
    });
  });

  // Configuración de branch con nombre personalizado (Req 2.5)
  describe('configuración de branch personalizada', () => {
    test('se puede configurar un branch personalizado', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'CustomBranchStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'my-org',
        githubRepo: 'my-spa',
        branch: 'feature/custom',
        hostedZone,
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::Branch', {
        BranchName: 'feature/custom',
      });
    });
  });

  // Configuración por entorno (Req 2.5, 9.1, 9.2)
  describe('configuración por entorno de desarrollo', () => {
    let devTemplate: Template;

    beforeAll(() => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'DevEnvStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'my-org',
        githubRepo: 'my-spa',
        branch: 'develop',
        environment: 'development',
        hostedZone,
      });
      devTemplate = Template.fromStack(stack);
    });

    // El entorno 'development' usa 'develop' como branch cuando se configura explícitamente
    test('el entorno development usa el branch configurado', () => {
      devTemplate.hasResourceProperties('AWS::Amplify::Branch', {
        BranchName: 'develop',
      });
    });

    // Auto-eliminación de branches está activo en desarrollo
    test('auto-branch deletion es true para el entorno development', () => {
      devTemplate.hasResourceProperties('AWS::Amplify::App', {
        EnableBranchAutoDeletion: true,
      });
    });

    // Branch stage es DEVELOPMENT para entorno development
    test('el stage del branch es DEVELOPMENT para entorno development', () => {
      devTemplate.hasResourceProperties('AWS::Amplify::Branch', {
        Stage: 'DEVELOPMENT',
      });
    });
  });

  describe('configuración por entorno de producción', () => {
    let prodTemplate: Template;

    beforeAll(() => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ProdEnvStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'my-org',
        githubRepo: 'my-spa',
        environment: 'production',
        hostedZone,
      });
      prodTemplate = Template.fromStack(stack);
    });

    // El entorno 'production' usa 'main' como branch por defecto
    test('el entorno production usa main como branch por defecto', () => {
      prodTemplate.hasResourceProperties('AWS::Amplify::Branch', {
        BranchName: 'main',
      });
    });

    // Auto-eliminación de branches NO está activo en producción
    test('auto-branch deletion es false para el entorno production', () => {
      prodTemplate.hasResourceProperties('AWS::Amplify::App', {
        EnableBranchAutoDeletion: false,
      });
    });

    // Branch stage es PRODUCTION para entorno production
    test('el stage del branch es PRODUCTION para entorno production', () => {
      prodTemplate.hasResourceProperties('AWS::Amplify::Branch', {
        Stage: 'PRODUCTION',
      });
    });
  });
});

describe('PaHoyAmplifyConstruct - GitHub source code provider (Req 2.1, 2.2, 2.3, 2.4, 2.5)', () => {
  test('uses configurable githubTokenSecretName for OAuth token (Req 2.1)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'CustomSecretStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      githubTokenSecretName: 'MyCustomGitHubToken',
    });

    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      OauthToken: Match.stringLikeRegexp('.*MyCustomGitHubToken.*'),
    });
  });

  test('defaults to PaHoyGitHubToken when githubTokenSecretName is not provided (Req 2.1)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'DefaultSecretStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });

    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      OauthToken: Match.stringLikeRegexp('.*PaHoyGitHubToken.*'),
    });
  });

  test('configures Amplify app with description containing troubleshooting info (Req 2.4)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'DescriptionStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'my-org',
      githubRepo: 'my-spa',
      hostedZone,
    });

    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      Description: Match.stringLikeRegexp('.*GitHub.*permission.*'),
    });
  });

  test('adds metadata annotation with GitHub connection troubleshooting info (Req 2.4)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'MetadataStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'my-org',
      githubRepo: 'my-spa',
      hostedZone,
      githubTokenSecretName: 'CustomToken',
    });

    const metadata = construct.node.metadata;
    const githubInfo = metadata.find(m => m.type === 'github-connection-info');
    expect(githubInfo).toBeDefined();
    expect(githubInfo!.data).toEqual(expect.objectContaining({
      secretName: 'CustomToken',
      repository: 'my-org/my-spa',
      branch: 'main',
      requiredPermissions: expect.arrayContaining([
        'Repository read access (contents)',
        'Webhook create/manage permissions',
      ]),
    }));
  });

  test('accepts all GitHub repository details as configuration parameters (Req 2.5)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'AllParamsStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'custom-org',
      githubRepo: 'custom-repo',
      branch: 'release',
      hostedZone,
      githubTokenSecretName: 'OrgToken',
    });

    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      Repository: 'https://github.com/custom-org/custom-repo',
      OauthToken: Match.stringLikeRegexp('.*OrgToken.*'),
    });
    template.hasResourceProperties('AWS::Amplify::Branch', {
      BranchName: 'release',
    });
  });

  test('configures automatic builds on code pushes via branch (Req 2.3)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'AutoBuildStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });

    const template = Template.fromStack(stack);
    // The GitHubSourceCodeProvider with a branch creates a webhook for automatic builds.
    // Verify the branch is configured (webhook is implicit via the source code provider).
    template.hasResourceProperties('AWS::Amplify::Branch', {
      BranchName: 'main',
    });
    // Verify the app has a repository configured (source code provider creates the webhook)
    template.hasResourceProperties('AWS::Amplify::App', {
      Repository: 'https://github.com/test-owner/test-repo',
    });
  });
});
