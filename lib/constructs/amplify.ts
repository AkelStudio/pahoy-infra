import * as cdk from 'aws-cdk-lib';
import * as amplify from '@aws-cdk/aws-amplify-alpha';
import * as codebuild from 'aws-cdk-lib/aws-codebuild';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { Construct } from 'constructs';

export interface PaHoyAmplifyProps {
  /**
   * GitHub repository owner (organization or username)
   */
  readonly githubOwner: string;
  
  /**
   * GitHub repository name
   */
  readonly githubRepo: string;
  
  /**
   * Domain name for the SPA (default: 'pahoy.online')
   * @default 'pahoy.online'
   */
  readonly domainName?: string;
  
  /**
   * Subdomain prefix (optional, e.g., 'app' for app.pahoy.online)
   */
  readonly subdomain?: string;
  
  /**
   * GitHub branch to monitor (default: 'main')
   * @default 'main'
   */
  readonly branch?: string;
  
  /**
   * Environment (development/production) for configuration overrides
   * @default 'production'
   */
  readonly environment?: 'development' | 'production';
  
  /**
   * Custom environment variables for the SPA build
   */
  readonly environmentVariables?: Record<string, string>;
  
  /**
   * Custom build specification (overrides default)
   */
  readonly buildSpec?: any;
  
  /**
   * Reference to existing Route 53 hosted zone
   */
  readonly hostedZone: route53.IHostedZone;
  
  /**
   * Backend API endpoint URL (default: 'https://api.pahoy.online')
   * @default 'https://api.pahoy.online'
   */
  readonly apiEndpoint?: string;

  /**
   * Name of the AWS Secrets Manager secret containing the GitHub OAuth token.
   * The secret must grant Amplify read access to the repository and
   * webhook permissions for the specified branch.
   * 
   * @default 'PaHoyGitHubToken'
   */
  readonly githubTokenSecretName?: string;
}

export class PaHoyAmplifyConstruct extends Construct {
  /** The created Amplify application */
  public readonly app: amplify.App;
  
  /** The custom domain configuration */
  public readonly domain?: amplify.Domain;
  
  /** The main deployment branch */
  public readonly branch: amplify.Branch;
  
  /** Full domain name for the SPA */
  public readonly fullDomain: string;

  constructor(scope: Construct, id: string, props: PaHoyAmplifyProps) {
    super(scope, id);

    // Validate required properties
    if (!props.githubOwner || props.githubOwner.trim() === '') {
      throw new Error('githubOwner is required');
    }
    
    if (!props.githubRepo || props.githubRepo.trim() === '') {
      throw new Error('githubRepo is required');
    }
    
    if (!props.hostedZone) {
      throw new Error('hostedZone is required');
    }

    // Resolve the GitHub token secret name (Req 2.4, 2.5)
    const githubTokenSecretName = props.githubTokenSecretName || 'PaHoyGitHubToken';

    // Determine full domain name with environment-specific defaults
    const domainName = props.domainName || 'pahoy.online';
    // When in development and no explicit subdomain is provided, default to 'dev' prefix
    const effectiveSubdomain = props.subdomain !== undefined 
      ? props.subdomain 
      : (props.environment === 'development' ? 'dev' : undefined);
    this.fullDomain = effectiveSubdomain 
      ? `${effectiveSubdomain}.${domainName}`
      : domainName;

    // Retrieve GitHub OAuth token from Secrets Manager (Req 2.1).
    // The secret must contain a personal access token or GitHub App token with:
    //   - Repository read access (contents)
    //   - Webhook management permissions for the target branch
    // If the connection fails, verify that:
    //   1. The secret exists in AWS Secrets Manager under the name configured
    //   2. The token has 'repo' scope (classic PAT) or read+webhook access (fine-grained)
    //   3. The token owner has access to the specified repository
    const oauthToken = cdk.SecretValue.secretsManager(githubTokenSecretName);

    // Create Amplify application with GitHub source code provider (Req 2.1, 2.3).
    // The GitHubSourceCodeProvider automatically configures:
    //   - Repository connection via OAuth token
    //   - Webhook for automatic builds on code pushes
    this.app = new amplify.App(this, 'AmplifyApp', {
      appName: `pahoy-spa-${props.environment || 'production'}`,
      sourceCodeProvider: new amplify.GitHubSourceCodeProvider({
        owner: props.githubOwner,
        repository: props.githubRepo,
        oauthToken,
      }),
      autoBranchDeletion: props.environment === 'development',
      environmentVariables: this.buildEnvironmentVariables(props),
      buildSpec: props.buildSpec || this.defaultBuildSpec(),
      description: `PaHoy SPA - ${props.githubOwner}/${props.githubRepo}. ` +
        `GitHub token: Secrets Manager '${githubTokenSecretName}'. ` +
        `If builds fail due to GitHub connection issues, ensure the token has repo read and webhook permissions.`,
    });

    // Grant Amplify service role permissions to read the GitHub token from Secrets Manager (Req 2.2).
    // This ensures the Amplify app can retrieve the OAuth token for repository access and webhook events.
    const amplifyRole = this.app.node.tryFindChild('Role') as iam.IRole | undefined;
    if (amplifyRole) {
      (amplifyRole as iam.Role).addToPolicy(new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['secretsmanager:GetSecretValue'],
        resources: [
          cdk.Stack.of(this).formatArn({
            service: 'secretsmanager',
            resource: 'secret',
            resourceName: `${githubTokenSecretName}*`,
            arnFormat: cdk.ArnFormat.COLON_RESOURCE_NAME,
          }),
        ],
      }));
    }

    // Determine branch name based on environment when not explicitly provided
    const defaultBranch = props.environment === 'development' ? 'develop' : 'main';
    const branchName = props.branch || defaultBranch;

    // Add main branch with environment-appropriate stage.
    // Automatic builds trigger on code pushes to this branch (Req 2.3).
    this.branch = this.app.addBranch('MainBranch', {
      branchName,
      stage: props.environment === 'production' ? 'PRODUCTION' : 'DEVELOPMENT',
    });

    // Configure custom domain if needed
    if (this.fullDomain !== domainName || effectiveSubdomain) {
      this.domain = this.app.addDomain('CustomDomain', {
        domainName: this.fullDomain,
        subDomains: effectiveSubdomain ? [
          {
            branch: this.branch,
            prefix: effectiveSubdomain,
          }
        ] : undefined,
      });
    }

    // Add SPA routing rules
    this.configureSPARouting();

    // Add metadata annotation for troubleshooting GitHub connection failures (Req 2.4).
    // This provides clear error messages indicating the required GitHub permissions.
    this.node.addMetadata('github-connection-info', {
      secretName: githubTokenSecretName,
      repository: `${props.githubOwner}/${props.githubRepo}`,
      branch: branchName,
      requiredPermissions: [
        'Repository read access (contents)',
        'Webhook create/manage permissions',
        'Pull request read access (for preview deployments)',
      ],
      troubleshooting: 'If GitHub connection fails: ' +
        `(1) Verify secret '${githubTokenSecretName}' exists in Secrets Manager, ` +
        '(2) Ensure token has repo scope (classic PAT) or read+webhook access (fine-grained PAT), ' +
        `(3) Confirm token owner has access to ${props.githubOwner}/${props.githubRepo}.`,
    });
  }

  /**
   * Build environment variables for the SPA
   */
  private buildEnvironmentVariables(props: PaHoyAmplifyProps): Record<string, string> {
    const baseVars: Record<string, string> = {
      REACT_APP_API_URL: props.apiEndpoint || 'https://api.pahoy.online',
      AWS_REGION: cdk.Stack.of(this).region,
      ENVIRONMENT: props.environment || 'production',
    };
    
    // Merge with custom variables (custom vars take precedence)
    return { ...baseVars, ...(props.environmentVariables || {}) };
  }

  /**
   * Default build specification for common SPA frameworks
   */
  private defaultBuildSpec(): codebuild.BuildSpec {
    return codebuild.BuildSpec.fromObjectToYaml({
      version: 1,
      frontend: {
        phases: {
          preBuild: {
            commands: ['npm ci'],
          },
          build: {
            commands: ['npm run build'],
          },
        },
        artifacts: {
          baseDirectory: 'dist',
          files: ['**/*'],
        },
        cache: {
          paths: ['node_modules/**/*'],
        },
      },
    });
  }

  /**
   * Configure SPA routing and redirect rules
   */
  private configureSPARouting(): void {
    // SPA routing rule - all non-file requests to index.html
    this.app.addCustomRule({
      source: '</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>',
      target: '/index.html',
      status: amplify.RedirectStatus.REWRITE,
    });

    // Custom 404 handling
    this.app.addCustomRule({
      source: '/<*>',
      target: '/index.html',
      status: amplify.RedirectStatus.NOT_FOUND_REWRITE,
    });
  }
}