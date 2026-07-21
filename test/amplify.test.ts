import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as codebuild from 'aws-cdk-lib/aws-codebuild';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { PaHoyAmplifyConstruct, SpaFramework } from '../lib/constructs/amplify';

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

describe('PaHoyAmplifyConstruct - Custom domain with Route 53 hosted zone (Req 3.1, 3.2, 3.3, 3.4, 3.5)', () => {
  test('always creates an AWS::Amplify::Domain resource for production (root domain) (Req 3.1)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ProdDomainStack');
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
    template.resourceCountIs('AWS::Amplify::Domain', 1);
    template.hasResourceProperties('AWS::Amplify::Domain', {
      DomainName: 'pahoy.online',
      SubDomainSettings: Match.arrayWith([
        Match.objectLike({
          Prefix: '',
        }),
      ]),
    });
  });

  test('always creates an AWS::Amplify::Domain resource for development (subdomain) (Req 3.4)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'DevDomainStack');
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
    template.resourceCountIs('AWS::Amplify::Domain', 1);
    template.hasResourceProperties('AWS::Amplify::Domain', {
      DomainName: 'pahoy.online',
      SubDomainSettings: Match.arrayWith([
        Match.objectLike({
          Prefix: 'dev',
        }),
      ]),
    });
  });

  test('creates domain with custom subdomain (Req 3.4)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'CustomSubdomainStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      subdomain: 'app',
    });

    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::Domain', {
      DomainName: 'pahoy.online',
      SubDomainSettings: Match.arrayWith([
        Match.objectLike({
          Prefix: 'app',
        }),
      ]),
    });
  });

  test('domain property is always defined (not optional) (Req 3.1)', () => {
    const { stack, hostedZone } = createTestStack();

    const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'production',
    });

    expect(construct.domain).toBeDefined();
  });

  test('domain uses root domain name even when subdomain is specified (Req 3.1, 3.5)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'RootDomainNameStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      subdomain: 'staging',
      domainName: 'pahoy.online',
    });

    const template = Template.fromStack(stack);
    // The domain resource should use the root domain, not the full subdomain
    template.hasResourceProperties('AWS::Amplify::Domain', {
      DomainName: 'pahoy.online',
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

describe('PaHoyAmplifyConstruct - Domain/subdomain selection logic (Req 3.4, 3.5, 9.4)', () => {
  describe('Route 53 record types', () => {
    test('root domain (production) produces A and AAAA record types', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'RootRecordTypesStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'production',
      });

      expect(construct.recordTypes).toEqual(['A', 'AAAA']);
    });

    test('subdomain (development) produces CNAME record type', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'SubdomainRecordTypesStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'development',
      });

      expect(construct.recordTypes).toEqual(['CNAME']);
    });

    test('explicit subdomain produces CNAME record type', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ExplicitSubdomainRecordTypesStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        subdomain: 'app',
      });

      expect(construct.recordTypes).toEqual(['CNAME']);
    });
  });

  describe('domain uniqueness per environment', () => {
    test('production uses root domain, development uses dev subdomain (Req 9.4)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'UniqueDomainsStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const prodConstruct = new PaHoyAmplifyConstruct(stack, 'ProdAmplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'production',
      });

      const devConstruct = new PaHoyAmplifyConstruct(stack, 'DevAmplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'development',
      });

      // Domains must be unique and not conflict
      expect(prodConstruct.fullDomain).toBe('pahoy.online');
      expect(devConstruct.fullDomain).toBe('dev.pahoy.online');
      expect(prodConstruct.fullDomain).not.toBe(devConstruct.fullDomain);
    });
  });

  describe('subdomain validation', () => {
    test("rejects 'api' subdomain (conflicts with backend) (Req 9.4)", () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ApiSubdomainStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      expect(() => {
        new PaHoyAmplifyConstruct(stack, 'Amplify', {
          githubOwner: 'test-owner',
          githubRepo: 'test-repo',
          hostedZone,
          subdomain: 'api',
        });
      }).toThrow("subdomain 'api' is reserved for the backend API service");
    });

    test('rejects subdomain starting with a hyphen (invalid DNS label)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'HyphenStartStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      expect(() => {
        new PaHoyAmplifyConstruct(stack, 'Amplify', {
          githubOwner: 'test-owner',
          githubRepo: 'test-repo',
          hostedZone,
          subdomain: '-invalid',
        });
      }).toThrow('is not a valid DNS label');
    });

    test('rejects subdomain ending with a hyphen (invalid DNS label)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'HyphenEndStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      expect(() => {
        new PaHoyAmplifyConstruct(stack, 'Amplify', {
          githubOwner: 'test-owner',
          githubRepo: 'test-repo',
          hostedZone,
          subdomain: 'invalid-',
        });
      }).toThrow('is not a valid DNS label');
    });

    test('rejects subdomain with uppercase letters (invalid DNS label)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'UppercaseStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      expect(() => {
        new PaHoyAmplifyConstruct(stack, 'Amplify', {
          githubOwner: 'test-owner',
          githubRepo: 'test-repo',
          hostedZone,
          subdomain: 'App',
        });
      }).toThrow('is not a valid DNS label');
    });

    test('accepts valid subdomain formats', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ValidSubdomainsStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      // Single character
      expect(() => {
        new PaHoyAmplifyConstruct(stack, 'Amplify1', {
          githubOwner: 'test-owner',
          githubRepo: 'test-repo',
          hostedZone,
          subdomain: 'a',
        });
      }).not.toThrow();

      // Hyphenated
      expect(() => {
        new PaHoyAmplifyConstruct(stack, 'Amplify2', {
          githubOwner: 'test-owner',
          githubRepo: 'test-repo',
          hostedZone,
          subdomain: 'my-app',
        });
      }).not.toThrow();

      // With digits
      expect(() => {
        new PaHoyAmplifyConstruct(stack, 'Amplify3', {
          githubOwner: 'test-owner',
          githubRepo: 'test-repo',
          hostedZone,
          subdomain: 'app2',
        });
      }).not.toThrow();
    });
  });
});

describe('PaHoyAmplifyConstruct - Domain configuration integration tests (Req 3.3, 3.5)', () => {
  describe('Domain verification flow (Req 3.5)', () => {
    test('domain uses the same root domain as the hosted zone for automatic verification', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'DomainVerifStack');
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
      // The Amplify Domain resource's DomainName matches the hosted zone's zone name,
      // enabling automatic domain verification without manual steps
      template.hasResourceProperties('AWS::Amplify::Domain', {
        DomainName: 'pahoy.online',
      });
    });

    test('domain verification works with subdomain configuration (same root zone)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'SubdomainVerifStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'development',
        subdomain: 'staging',
      });

      const template = Template.fromStack(stack);
      // Even with a subdomain, the Amplify Domain resource uses the root domain
      // matching the hosted zone, so verification is automatic
      template.hasResourceProperties('AWS::Amplify::Domain', {
        DomainName: 'pahoy.online',
      });
    });

    test('no manual domain verification resources are created (automatic via Route 53)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'NoManualVerifStack');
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
      // No manual verification CNAME records should be created;
      // Amplify handles verification automatically when the domain is in the same account/zone
      template.resourceCountIs('AWS::Route53::RecordSet', 0);
    });
  });

  describe('Route 53 record creation (Req 3.2)', () => {
    test('production domain SubDomainSettings contains branch reference with empty prefix', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ProdSubDomainSettingsStack');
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
      template.hasResourceProperties('AWS::Amplify::Domain', {
        SubDomainSettings: Match.arrayWith([
          Match.objectLike({
            Prefix: '',
            BranchName: Match.anyValue(),
          }),
        ]),
      });
    });

    test('development domain SubDomainSettings contains branch reference with dev prefix', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'DevSubDomainSettingsStack');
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
      template.hasResourceProperties('AWS::Amplify::Domain', {
        SubDomainSettings: Match.arrayWith([
          Match.objectLike({
            Prefix: 'dev',
            BranchName: Match.anyValue(),
          }),
        ]),
      });
    });

    test('domain SubDomainSettings contains exactly one entry (one branch mapping)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'SingleEntryStack');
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
      template.hasResourceProperties('AWS::Amplify::Domain', {
        SubDomainSettings: Match.arrayEquals([
          Match.objectLike({
            Prefix: '',
            BranchName: Match.anyValue(),
          }),
        ]),
      });
    });
  });

  describe('SSL certificate provisioning (Req 3.3)', () => {
    test('Amplify Domain resource is created (handles ACM certificate automatically)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'SSLCertStack');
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
      // The AWS::Amplify::Domain resource automatically provisions an ACM certificate
      template.resourceCountIs('AWS::Amplify::Domain', 1);
    });

    test('domain resource references the correct Amplify app via AppId', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'AppIdRefStack');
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
      // Verify the domain resource's AppId references the Amplify app (via Fn::GetAtt)
      template.hasResourceProperties('AWS::Amplify::Domain', {
        AppId: Match.objectLike({
          'Fn::GetAtt': Match.arrayWith([Match.stringLikeRegexp('.*AmplifyApp.*')]),
        }),
      });
    });

    test('domain creation succeeds with valid hosted zone reference for development', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ValidZoneDevStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      // Should not throw - domain creation with valid zone is successful
      expect(() => {
        new PaHoyAmplifyConstruct(stack, 'Amplify', {
          githubOwner: 'test-owner',
          githubRepo: 'test-repo',
          hostedZone,
          environment: 'development',
        });
        Template.fromStack(stack);
      }).not.toThrow();
    });
  });

  describe('End-to-end domain configuration scenarios', () => {
    test('full production stack synthesis with root domain (A/AAAA records)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'E2EProdStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'production',
      });

      const template = Template.fromStack(stack);

      // Verify full production domain configuration
      expect(construct.fullDomain).toBe('pahoy.online');
      expect(construct.recordTypes).toEqual(['A', 'AAAA']);
      template.resourceCountIs('AWS::Amplify::Domain', 1);
      template.hasResourceProperties('AWS::Amplify::Domain', {
        DomainName: 'pahoy.online',
        SubDomainSettings: Match.arrayWith([
          Match.objectLike({ Prefix: '' }),
        ]),
      });
      template.hasResourceProperties('AWS::Amplify::Branch', {
        BranchName: 'main',
        Stage: 'PRODUCTION',
      });
    });

    test('full development stack synthesis with dev subdomain (CNAME record)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'E2EDevStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'development',
      });

      const template = Template.fromStack(stack);

      // Verify full development domain configuration
      expect(construct.fullDomain).toBe('dev.pahoy.online');
      expect(construct.recordTypes).toEqual(['CNAME']);
      template.resourceCountIs('AWS::Amplify::Domain', 1);
      template.hasResourceProperties('AWS::Amplify::Domain', {
        DomainName: 'pahoy.online',
        SubDomainSettings: Match.arrayWith([
          Match.objectLike({ Prefix: 'dev' }),
        ]),
      });
      template.hasResourceProperties('AWS::Amplify::Branch', {
        BranchName: 'develop',
        Stage: 'DEVELOPMENT',
      });
    });

    test('custom domain name override uses specified domain instead of default', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'CustomDomainStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'ZXXXXXXXXX',
        zoneName: 'myapp.dev',
      });

      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        domainName: 'myapp.dev',
        environment: 'production',
      });

      const template = Template.fromStack(stack);

      // Verify custom domain is used
      expect(construct.fullDomain).toBe('myapp.dev');
      template.hasResourceProperties('AWS::Amplify::Domain', {
        DomainName: 'myapp.dev',
        SubDomainSettings: Match.arrayWith([
          Match.objectLike({ Prefix: '' }),
        ]),
      });
    });
  });
});

describe('PaHoyAmplifyConstruct - Framework-specific build specifications (Req 4.1, 4.2, 4.4)', () => {
  describe('default build spec (generic framework)', () => {
    test('uses dist/ as base directory when no framework is specified (Req 4.1)', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*baseDirectory.*dist.*'),
      });
    });

    test('includes npm ci preBuild command (Req 4.1)', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*npm ci.*'),
      });
    });

    test('includes node_modules cache path (Req 4.4)', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*node_modules/\\*\\*/\\*.*'),
      });
    });
  });

  describe('React framework build spec', () => {
    test('uses build/ as base directory for React (Req 4.1)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ReactStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'react',
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*baseDirectory.*build.*'),
      });
    });

    test('includes node_modules cache for React (Req 4.4)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ReactCacheStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'react',
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*node_modules/\\*\\*/\\*.*'),
      });
    });
  });

  describe('Vue framework build spec', () => {
    test('uses dist/ as base directory for Vue (Req 4.1)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'VueStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'vue',
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*baseDirectory.*dist.*'),
      });
    });

    test('includes node_modules cache for Vue (Req 4.4)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'VueCacheStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'vue',
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*node_modules/\\*\\*/\\*.*'),
      });
    });
  });

  describe('Angular framework build spec', () => {
    test('uses dist/ as base directory for Angular (Req 4.1)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'AngularStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'angular',
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*baseDirectory.*dist.*'),
      });
    });

    test('uses --configuration production flag for Angular build (Req 4.1)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'AngularProdBuildStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'angular',
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*--configuration production.*'),
      });
    });

    test('includes node_modules cache for Angular (Req 4.4)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'AngularCacheStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'angular',
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*node_modules/\\*\\*/\\*.*'),
      });
    });
  });

  describe('custom buildSpec override (Req 4.2)', () => {
    test('custom buildSpec overrides framework-specific default', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'CustomBuildSpecStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const customBuildSpec = codebuild.BuildSpec.fromObjectToYaml({
        version: 1,
        frontend: {
          phases: {
            preBuild: { commands: ['yarn install'] },
            build: { commands: ['yarn build'] },
          },
          artifacts: {
            baseDirectory: 'output',
            files: ['**/*'],
          },
          cache: { paths: ['node_modules/**/*', '.cache/**/*'] },
        },
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'react',
        buildSpec: customBuildSpec,
      });
      const template = Template.fromStack(stack);
      // Custom buildSpec uses 'yarn install' instead of 'npm ci'
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*yarn install.*'),
      });
    });

    test('custom buildSpec takes precedence even when framework is set', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'CustomOverrideStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const customBuildSpec = codebuild.BuildSpec.fromObjectToYaml({
        version: 1,
        frontend: {
          phases: {
            preBuild: { commands: ['pnpm install'] },
            build: { commands: ['pnpm build'] },
          },
          artifacts: {
            baseDirectory: 'custom-output',
            files: ['**/*'],
          },
          cache: { paths: ['node_modules/**/*'] },
        },
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        framework: 'angular',
        buildSpec: customBuildSpec,
      });
      const template = Template.fromStack(stack);
      // Should NOT have Angular-specific configuration, should have custom
      template.hasResourceProperties('AWS::Amplify::App', {
        BuildSpec: Match.stringLikeRegexp('.*pnpm install.*'),
      });
    });
  });
});

describe('PaHoyAmplifyConstruct - Environment variable injection (Req 7.1, 7.2, 7.3, 7.4, 7.5)', () => {
  describe('Base environment variables (Req 7.1, 7.2)', () => {
    test('injects REACT_APP_API_URL with default value https://api.pahoy.online (Req 7.1)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ApiUrlStack');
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
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'REACT_APP_API_URL', Value: 'https://api.pahoy.online' }),
        ]),
      });
    });

    test('injects AWS_REGION from the stack region (Req 7.2)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'RegionStack', { env: { region: 'us-east-1' } });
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
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'AWS_REGION', Value: 'us-east-1' }),
        ]),
      });
    });
  });

  describe('Custom environment variables override defaults (Req 7.3)', () => {
    test('custom variables can override REACT_APP_API_URL (Req 7.3)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'OverrideApiStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environmentVariables: { REACT_APP_API_URL: 'https://custom-api.example.com' },
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'REACT_APP_API_URL', Value: 'https://custom-api.example.com' }),
        ]),
      });
    });
  });

  describe('Cognito environment variables (Req 7.4)', () => {
    test('injects Cognito env vars when both cognitoUserPoolId and cognitoClientId are provided (Req 7.4)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'CognitoStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        cognitoUserPoolId: 'us-east-1_ABC123',
        cognitoClientId: '1234567890abcdef',
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'REACT_APP_COGNITO_USER_POOL_ID', Value: 'us-east-1_ABC123' }),
          Match.objectLike({ Name: 'REACT_APP_COGNITO_CLIENT_ID', Value: '1234567890abcdef' }),
        ]),
      });
    });

    test('does NOT inject Cognito env vars when only cognitoUserPoolId is provided (Req 7.4)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'CognitoPartialStack1');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        cognitoUserPoolId: 'us-east-1_ABC123',
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        EnvironmentVariables: Match.not(
          Match.arrayWith([
            Match.objectLike({ Name: 'REACT_APP_COGNITO_USER_POOL_ID' }),
          ]),
        ),
      });
    });

    test('does NOT inject Cognito env vars when only cognitoClientId is provided (Req 7.4)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'CognitoPartialStack2');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        cognitoClientId: '1234567890abcdef',
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::App', {
        EnvironmentVariables: Match.not(
          Match.arrayWith([
            Match.objectLike({ Name: 'REACT_APP_COGNITO_CLIENT_ID' }),
          ]),
        ),
      });
    });

    test('does NOT inject Cognito env vars when neither is provided (Req 7.4)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'NoCognitoStack');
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
        EnvironmentVariables: Match.not(
          Match.arrayWith([
            Match.objectLike({ Name: 'REACT_APP_COGNITO_USER_POOL_ID' }),
          ]),
        ),
      });
      template.hasResourceProperties('AWS::Amplify::App', {
        EnvironmentVariables: Match.not(
          Match.arrayWith([
            Match.objectLike({ Name: 'REACT_APP_COGNITO_CLIENT_ID' }),
          ]),
        ),
      });
    });
  });

  describe('Branch-level environment variables (Req 7.5)', () => {
    test('environment variables are set on the branch resource (Req 7.5)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'BranchEnvStack');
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
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'REACT_APP_API_URL', Value: 'https://api.pahoy.online' }),
          Match.objectLike({ Name: 'ENVIRONMENT', Value: 'production' }),
        ]),
      });
    });

    test('branch-level env vars include Cognito variables when provided (Req 7.4, 7.5)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'BranchCognitoStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        cognitoUserPoolId: 'us-east-1_POOL1',
        cognitoClientId: 'client123',
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::Branch', {
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'REACT_APP_COGNITO_USER_POOL_ID', Value: 'us-east-1_POOL1' }),
          Match.objectLike({ Name: 'REACT_APP_COGNITO_CLIENT_ID', Value: 'client123' }),
        ]),
      });
    });

    test('branch-level env vars include custom environment variables (Req 7.3, 7.5)', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'BranchCustomEnvStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environmentVariables: { MY_CUSTOM_VAR: 'custom-value' },
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Amplify::Branch', {
        EnvironmentVariables: Match.arrayWith([
          Match.objectLike({ Name: 'MY_CUSTOM_VAR', Value: 'custom-value' }),
        ]),
      });
    });
  });
});

describe('PaHoyAmplifyConstruct - Build configuration: Environment variable injection in build context (Req 4.3)', () => {
  test('build spec has environment variables available during build phase via Amplify app-level EnvironmentVariables', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      apiEndpoint: 'https://api.pahoy.online',
      cognitoUserPoolId: 'us-east-1_TESTPOOL',
      cognitoClientId: 'testclientid123',
      environmentVariables: { CUSTOM_BUILD_VAR: 'custom-value' },
    });
    const template = Template.fromStack(stack);

    // Verify API endpoint is available at app level during build
    template.hasResourceProperties('AWS::Amplify::App', {
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'REACT_APP_API_URL', Value: 'https://api.pahoy.online' }),
      ]),
    });

    // Verify Cognito config is available during build
    template.hasResourceProperties('AWS::Amplify::App', {
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'REACT_APP_COGNITO_USER_POOL_ID', Value: 'us-east-1_TESTPOOL' }),
        Match.objectLike({ Name: 'REACT_APP_COGNITO_CLIENT_ID', Value: 'testclientid123' }),
      ]),
    });

    // Verify custom env vars are injected
    template.hasResourceProperties('AWS::Amplify::App', {
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'CUSTOM_BUILD_VAR', Value: 'custom-value' }),
      ]),
    });
  });

  test('environment variables are injected at both app level AND branch level for build availability (Req 4.3)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'DualEnvVarStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
      environment: 'production',
      environmentVariables: { MY_VAR: 'my-value' },
    });

    const template = Template.fromStack(stack);

    // App-level env vars (available globally during all builds)
    template.hasResourceProperties('AWS::Amplify::App', {
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'REACT_APP_API_URL', Value: 'https://api.pahoy.online' }),
        Match.objectLike({ Name: 'MY_VAR', Value: 'my-value' }),
      ]),
    });

    // Branch-level env vars (available during branch-specific builds)
    template.hasResourceProperties('AWS::Amplify::Branch', {
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'REACT_APP_API_URL', Value: 'https://api.pahoy.online' }),
        Match.objectLike({ Name: 'MY_VAR', Value: 'my-value' }),
      ]),
    });
  });

  test('AWS_REGION is injected as build environment variable for SPA AWS SDK usage (Req 4.3)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'RegionBuildStack', { env: { region: 'eu-west-1' } });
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
      EnvironmentVariables: Match.arrayWith([
        Match.objectLike({ Name: 'AWS_REGION', Value: 'eu-west-1' }),
      ]),
    });
  });
});

describe('PaHoyAmplifyConstruct - Build specification structure (Req 4.3, 4.5)', () => {
  test('build spec has version 1 (Req 4.3)', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      BuildSpec: Match.stringLikeRegexp('version.*1'),
    });
  });

  test('build spec includes preBuild phase with npm ci command (Req 4.3)', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      BuildSpec: Match.stringLikeRegexp('.*preBuild[\\s\\S]*npm ci.*'),
    });
  });

  test('build spec includes build phase with npm run build command (Req 4.3)', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      BuildSpec: Match.stringLikeRegexp('.*npm run build.*'),
    });
  });

  test('build spec includes artifacts section with baseDirectory (Req 4.3)', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      BuildSpec: Match.stringLikeRegexp('.*artifacts[\\s\\S]*baseDirectory.*'),
    });
  });

  test('build spec includes cache section with node_modules path (Req 4.3, 4.5)', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      BuildSpec: Match.stringLikeRegexp('.*cache[\\s\\S]*node_modules.*'),
    });
  });

  test('build spec structure follows Amplify frontend.phases pattern (Req 4.3)', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    const template = Template.fromStack(stack);
    // Verify the YAML structure has 'frontend' top-level key containing phases
    template.hasResourceProperties('AWS::Amplify::App', {
      BuildSpec: Match.stringLikeRegexp('.*frontend[\\s\\S]*phases[\\s\\S]*preBuild[\\s\\S]*build.*'),
    });
  });

  test('build spec artifacts include all files pattern (**/*) (Req 4.3)', () => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    const template = Template.fromStack(stack);
    template.hasResourceProperties('AWS::Amplify::App', {
      BuildSpec: Match.stringLikeRegexp('.*\\*\\*/\\*.*'),
    });
  });
});

describe('PaHoyAmplifyConstruct - SPA routing configuration (Req 10.1, 10.2, 10.3, 10.4, 10.5)', () => {
  let template: Template;

  beforeAll(() => {
    const { stack, hostedZone } = createTestStack();
    new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    template = Template.fromStack(stack);
  });

  test('creates custom rule for SPA routing that rewrites to /index.html (Req 10.1)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomRules: Match.arrayWith([
        Match.objectLike({
          Target: '/index.html',
          Status: '200',
        }),
      ]),
    });
  });

  test('SPA routing regex pattern excludes static asset extensions (Req 10.1)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomRules: Match.arrayWith([
        Match.objectLike({
          Source: Match.stringLikeRegexp('.*css.*gif.*ico.*jpg.*js.*png.*'),
          Target: '/index.html',
          Status: '200',
        }),
      ]),
    });
  });

  test('creates 404 catch-all rule that rewrites to /index.html (Req 10.3)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomRules: Match.arrayWith([
        Match.objectLike({
          Source: '/<*>',
          Target: '/index.html',
          Status: '404-200',
        }),
      ]),
    });
  });

  test('custom response headers for HTML files have no-cache configuration (Req 10.4)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp('.*\\.html[\\s\\S]*Cache-Control[\\s\\S]*no-cache.*'),
    });
  });

  test('custom response headers for static assets have immutable long-term cache (Req 10.4)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp('.*/static/\\*\\*[\\s\\S]*max-age=31536000.*immutable.*'),
    });
  });

  test('custom response headers for images have medium-term cache (Req 10.4)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp('.*gif.*jpg.*png.*svg[\\s\\S]*max-age=2592000.*'),
    });
  });

  test('custom response headers for fonts have long-term cache (Req 10.4)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp('.*woff.*woff2.*ttf[\\s\\S]*max-age=31536000.*'),
    });
  });

  test('custom response headers for service worker have no-cache (Req 10.4)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp('.*service-worker\\.js[\\s\\S]*no-cache.*'),
    });
  });

  test('custom response headers include Strict-Transport-Security (HSTS) for SSL/TLS enforcement (Req 8.2)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp('.*Strict-Transport-Security[\\s\\S]*max-age=31536000.*includeSubDomains.*'),
    });
  });

  test('custom response headers include X-Content-Type-Options nosniff (Req 8.2)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp('.*X-Content-Type-Options[\\s\\S]*nosniff.*'),
    });
  });

  test('custom response headers include X-Frame-Options DENY (Req 8.2)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp('.*X-Frame-Options[\\s\\S]*DENY.*'),
    });
  });
});

describe('PaHoyAmplifyConstruct - Monitoring and alerting (Req 8.1, 8.2, 8.3, 8.4, 8.5)', () => {
  describe('Build failure notifications (Req 8.1)', () => {
    test('creates an SNS topic for build notifications when no external topic provided', () => {
      const { stack, hostedZone } = createTestStack();
      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'production',
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::SNS::Topic', {
        DisplayName: 'PaHoy Amplify Build Notifications (production)',
      });
      expect(construct.buildNotificationTopic).toBeDefined();
    });

    test('creates an EventBridge rule for Amplify build failures', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'production',
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Events::Rule', {
        Name: 'pahoy-amplify-build-failure-production',
        Description: 'Captures Amplify build failure events for notification',
        EventPattern: Match.objectLike({
          source: ['aws.amplify'],
          'detail-type': ['Amplify Deployment Status Change'],
          detail: {
            jobStatus: ['FAILED'],
          },
        }),
      });
    });

    test('EventBridge rule targets the SNS topic', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'production',
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::Events::Rule', {
        Targets: Match.arrayWith([
          Match.objectLike({
            Arn: Match.objectLike({
              Ref: Match.stringLikeRegexp('.*BuildNotificationTopic.*'),
            }),
          }),
        ]),
      });
    });

    test('uses external notification topic when provided', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'ExternalTopicStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      const externalTopic = new (require('aws-cdk-lib/aws-sns')).Topic(stack, 'ExternalTopic', {
        displayName: 'External Alerts',
      });

      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        notificationTopic: externalTopic,
      });

      expect(construct.buildNotificationTopic).toBe(externalTopic);
    });

    test('adds email subscription when alertEmail is provided', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'AlertEmailStack');
      const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        zoneName: 'pahoy.online',
      });

      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        alertEmail: 'alerts@example.com',
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::SNS::Subscription', {
        Protocol: 'email',
        Endpoint: 'alerts@example.com',
      });
    });

    test('buildFailureRule property is exposed and defined', () => {
      const { stack, hostedZone } = createTestStack();
      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });

      expect(construct.buildFailureRule).toBeDefined();
    });
  });

  describe('IAM permissions - least privilege (Req 8.3)', () => {
    test('Amplify service role has S3 artifact access policy', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Sid: 'AmplifyS3ArtifactAccess',
              Effect: 'Allow',
              Action: ['s3:GetObject', 's3:PutObject', 's3:ListBucket'],
            }),
          ]),
        }),
      });
    });

    test('Amplify service role has Route 53 access scoped to hosted zone', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });

      const template = Template.fromStack(stack);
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

    test('Amplify service role has ACM certificate access', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Sid: 'AmplifyCertificateAccess',
              Effect: 'Allow',
              Action: ['acm:RequestCertificate', 'acm:DescribeCertificate', 'acm:ListCertificates'],
            }),
          ]),
        }),
      });
    });

    test('Amplify service role has Secrets Manager access scoped to token secret', () => {
      const { stack, hostedZone } = createTestStack();
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Effect: 'Allow',
              Action: 'secretsmanager:GetSecretValue',
            }),
          ]),
        }),
      });
    });
  });

  describe('Domain verification error messages (Req 8.4)', () => {
    test('adds domain-verification-info metadata with troubleshooting guidance', () => {
      const { stack, hostedZone } = createTestStack();
      const construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: 'test-repo',
        hostedZone,
        environment: 'production',
      });

      const metadata = construct.node.metadata;
      const domainInfo = metadata.find(m => m.type === 'domain-verification-info');
      expect(domainInfo).toBeDefined();
      expect(domainInfo!.data).toEqual(expect.objectContaining({
        domain: 'pahoy.online',
        hostedZoneId: 'Z028586932K1LAHMW95VE',
        troubleshooting: expect.stringContaining('domain verification'),
      }));
    });
  });

  describe('Resource naming and tagging (Req 8.5)', () => {
    test('EventBridge rule follows naming convention with environment', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'NamingStack');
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
      template.hasResourceProperties('AWS::Events::Rule', {
        Name: 'pahoy-amplify-build-failure-development',
      });
    });

    test('SNS topic display name includes environment', () => {
      const app = new cdk.App();
      const stack = new cdk.Stack(app, 'TopicNamingStack');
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
      template.hasResourceProperties('AWS::SNS::Topic', {
        DisplayName: 'PaHoy Amplify Build Notifications (development)',
      });
    });
  });
});
