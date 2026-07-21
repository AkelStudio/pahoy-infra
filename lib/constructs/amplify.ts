import * as cdk from 'aws-cdk-lib';
import * as amplify from '@aws-cdk/aws-amplify-alpha';
import * as codebuild from 'aws-cdk-lib/aws-codebuild';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as events from 'aws-cdk-lib/aws-events';
import * as events_targets from 'aws-cdk-lib/aws-events-targets';
import { Construct } from 'constructs';

/**
 * Supported SPA framework types for build specification generation.
 * Each framework has specific build output directories and commands.
 */
export type SpaFramework = 'react' | 'vue' | 'angular' | 'generic';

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
   * Custom build specification (overrides default).
   * When provided, this takes precedence over the framework-specific default build spec.
   */
  readonly buildSpec?: any;

  /**
   * SPA framework type used to select the appropriate default build specification.
   * Each framework has optimized build commands and artifact directories:
   * - `react`: Uses `build/` as artifact directory
   * - `vue`: Uses `dist/` as artifact directory
   * - `angular`: Uses `dist/` as artifact directory with `--configuration production` flag
   * - `generic`: Uses `dist/` as artifact directory (suitable for most SPA frameworks)
   *
   * This is ignored when a custom `buildSpec` is provided.
   * @default 'generic'
   */
  readonly framework?: SpaFramework;
  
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

  /**
   * Cognito User Pool ID to inject as environment variable `REACT_APP_COGNITO_USER_POOL_ID`.
   * When provided along with `cognitoClientId`, allows the SPA to authenticate users
   * against the specified Cognito User Pool.
   */
  readonly cognitoUserPoolId?: string;

  /**
   * Cognito App Client ID to inject as environment variable `REACT_APP_COGNITO_CLIENT_ID`.
   * When provided along with `cognitoUserPoolId`, allows the SPA to authenticate users
   * against the specified Cognito User Pool.
   */
  readonly cognitoClientId?: string;

  /**
   * Email address to receive build failure notifications (Req 8.1).
   * When provided, an email subscription is added to the build notifications SNS topic.
   */
  readonly alertEmail?: string;

  /**
   * Existing SNS topic to use for build failure notifications (Req 8.1).
   * When provided, build failure events will be sent to this topic instead of creating a new one.
   * Useful for integrating with the billing construct's existing notification topic.
   */
  readonly notificationTopic?: sns.ITopic;
}

export class PaHoyAmplifyConstruct extends Construct {
  /** The created Amplify application */
  public readonly app: amplify.App;
  
  /** The custom domain configuration (Req 3.1, 3.2, 3.3, 3.5) */
  public readonly domain: amplify.Domain;
  
  /** The main deployment branch */
  public readonly branch: amplify.Branch;
  
  /** Full domain name for the SPA */
  public readonly fullDomain: string;

  /**
   * Route 53 record types that Amplify will create for this domain configuration (Req 3.4).
   * - Root domain (no subdomain prefix): Amplify creates A and AAAA alias records pointing
   *   to the CloudFront distribution backing the Amplify app.
   * - Subdomain (e.g., 'dev', 'app'): Amplify creates a CNAME record pointing to the
   *   Amplify distribution URL.
   */
  public readonly recordTypes: ('A' | 'AAAA' | 'CNAME')[];

  /**
   * SNS topic for Amplify build failure notifications (Req 8.1).
   * Build failure events from EventBridge are sent to this topic.
   */
  public readonly buildNotificationTopic: sns.ITopic;

  /**
   * EventBridge rule that captures Amplify build failure events (Req 8.1).
   */
  public readonly buildFailureRule: events.Rule;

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

    // Validate subdomain format and reserved names (Req 3.4, 9.4)
    if (effectiveSubdomain !== undefined && effectiveSubdomain !== '') {
      // 'api' is reserved for the backend Elastic Beanstalk service at api.pahoy.online
      if (effectiveSubdomain === 'api') {
        throw new Error(
          "subdomain 'api' is reserved for the backend API service (api.pahoy.online). " +
          'Choose a different subdomain.'
        );
      }
      // Validate DNS label format: lowercase letters, digits, hyphens; no leading/trailing hyphens;
      // max 63 characters per DNS label specification (RFC 1035)
      if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(effectiveSubdomain)) {
        throw new Error(
          `subdomain '${effectiveSubdomain}' is not a valid DNS label. ` +
          'A subdomain must contain only lowercase letters, digits, and hyphens, ' +
          'must start and end with a letter or digit, and must be 63 characters or fewer.'
        );
      }
    }

    this.fullDomain = effectiveSubdomain 
      ? `${effectiveSubdomain}.${domainName}`
      : domainName;

    // Determine Route 53 record types based on whether a subdomain is used (Req 3.4).
    // Amplify's addDomain internally creates these records in Route 53 during deployment.
    this.recordTypes = this.getDomainRecordTypes(effectiveSubdomain);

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
      buildSpec: props.buildSpec || this.defaultBuildSpec(props.framework),
      customResponseHeaders: PaHoyAmplifyConstruct.buildCacheHeaders(),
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
    // Environment variables are set at the branch level as well (Req 7.5),
    // ensuring they are available during branch-specific builds.
    this.branch = this.app.addBranch('MainBranch', {
      branchName,
      stage: props.environment === 'production' ? 'PRODUCTION' : 'DEVELOPMENT',
      environmentVariables: this.buildEnvironmentVariables(props),
    });

    // Configure custom domain with existing Route 53 hosted zone (Req 3.1, 3.2, 3.3, 3.4, 3.5).
    // Amplify's addDomain handles:
    //   - SSL/TLS certificate provisioning via ACM (Req 3.3)
    //   - Route 53 record creation (A, AAAA, or CNAME) (Req 3.2)
    //   - Domain ownership verification via Route 53 (Req 3.5)
    // The domainName parameter should always be the root domain (e.g., 'pahoy.online').
    // Subdomains are specified via the subDomains array with a prefix.
    // For root domain usage, an empty string prefix maps the branch to the root domain.
    this.domain = this.app.addDomain('CustomDomain', {
      domainName: domainName,
      subDomains: [
        {
          branch: this.branch,
          prefix: effectiveSubdomain || '',
        },
      ],
    });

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

    // --- Monitoring and Alerting (Req 8.1, 8.2, 8.3, 8.4, 8.5) ---

    // Build failure notifications via SNS and EventBridge (Req 8.1).
    // Use an existing topic if provided, otherwise create a new one.
    if (props.notificationTopic) {
      this.buildNotificationTopic = props.notificationTopic;
    } else {
      this.buildNotificationTopic = new sns.Topic(this, 'BuildNotificationTopic', {
        displayName: `PaHoy Amplify Build Notifications (${props.environment || 'production'})`,
      });
    }

    // Add email subscription if alertEmail is provided
    if (props.alertEmail) {
      new sns.Subscription(this, 'BuildAlertEmailSubscription', {
        topic: this.buildNotificationTopic as sns.Topic,
        protocol: sns.SubscriptionProtocol.EMAIL,
        endpoint: props.alertEmail,
      });
    }

    // EventBridge rule to capture Amplify build failure events (Req 8.1).
    // Matches Amplify Build State Change events with jobStatus: FAILED.
    this.buildFailureRule = new events.Rule(this, 'BuildFailureRule', {
      ruleName: `pahoy-amplify-build-failure-${props.environment || 'production'}`,
      description: 'Captures Amplify build failure events for notification',
      eventPattern: {
        source: ['aws.amplify'],
        detailType: ['Amplify Deployment Status Change'],
        detail: {
          jobStatus: ['FAILED'],
        },
      },
    });

    // Add the SNS topic as a target for the build failure rule
    this.buildFailureRule.addTarget(new events_targets.SnsTopic(this.buildNotificationTopic, {
      message: events.RuleTargetInput.fromText(
        `Amplify build FAILED for app ${props.githubOwner}/${props.githubRepo} ` +
        `(branch: ${branchName}, environment: ${props.environment || 'production'}). ` +
        'Check the Amplify console for build logs.',
      ),
    }));

    // IAM permissions following least privilege (Req 8.3).
    // Extend the Amplify service role with additional permissions required for operation.
    if (amplifyRole) {
      // S3 access for artifact storage (limited to Amplify-managed buckets)
      (amplifyRole as iam.Role).addToPolicy(new iam.PolicyStatement({
        sid: 'AmplifyS3ArtifactAccess',
        effect: iam.Effect.ALLOW,
        actions: [
          's3:GetObject',
          's3:PutObject',
          's3:ListBucket',
        ],
        resources: [
          cdk.Stack.of(this).formatArn({
            service: 's3',
            resource: `amplify-*`,
            region: '',
            account: '',
          }),
          cdk.Stack.of(this).formatArn({
            service: 's3',
            resource: `amplify-*`,
            resourceName: '*',
            region: '',
            account: '',
          }),
        ],
      }));

      // Route 53 DNS management scoped to the hosted zone (Req 8.3)
      (amplifyRole as iam.Role).addToPolicy(new iam.PolicyStatement({
        sid: 'AmplifyRoute53Access',
        effect: iam.Effect.ALLOW,
        actions: [
          'route53:ChangeResourceRecordSets',
          'route53:ListResourceRecordSets',
        ],
        resources: [
          `arn:aws:route53:::hostedzone/${props.hostedZone.hostedZoneId}`,
        ],
      }));

      // ACM certificate management for domain SSL (Req 8.3)
      (amplifyRole as iam.Role).addToPolicy(new iam.PolicyStatement({
        sid: 'AmplifyCertificateAccess',
        effect: iam.Effect.ALLOW,
        actions: [
          'acm:RequestCertificate',
          'acm:DescribeCertificate',
          'acm:ListCertificates',
        ],
        resources: ['*'],
      }));
    }

    // Domain verification/SSL failure troubleshooting metadata (Req 8.4).
    // Provides clear error messages in CDK synthesis output for domain/cert failures.
    this.node.addMetadata('domain-verification-info', {
      domain: this.fullDomain,
      hostedZoneId: props.hostedZone.hostedZoneId,
      troubleshooting: 'If domain verification or SSL certificate provisioning fails: ' +
        `(1) Verify the hosted zone '${props.hostedZone.hostedZoneId}' has correct NS records at the registrar, ` +
        `(2) Ensure no other Amplify app is using the domain '${this.fullDomain}', ` +
        '(3) Check that the AWS account has permission to create ACM certificates, ' +
        '(4) Domain verification can take up to 48 hours for DNS propagation.',
    });

    // Resource tagging for consistency (Req 8.5).
    // Follow the project's existing patterns for resource naming and tagging.
    cdk.Tags.of(this).add('Project', 'PaHoy');
    cdk.Tags.of(this).add('Component', 'Amplify-SPA');
    cdk.Tags.of(this).add('Environment', props.environment || 'production');
  }

  /**
   * Build environment variables for the SPA.
   * Injects base variables (API URL, region, environment), optional Cognito variables,
   * and merges with custom variables (custom vars take precedence over defaults).
   */
  private buildEnvironmentVariables(props: PaHoyAmplifyProps): Record<string, string> {
    const baseVars: Record<string, string> = {
      REACT_APP_API_URL: props.apiEndpoint || 'https://api.pahoy.online',
      AWS_REGION: cdk.Stack.of(this).region,
      ENVIRONMENT: props.environment || 'production',
    };

    // Add Cognito variables if both User Pool ID and Client ID are provided (Req 7.4)
    if (props.cognitoUserPoolId && props.cognitoClientId) {
      baseVars.REACT_APP_COGNITO_USER_POOL_ID = props.cognitoUserPoolId;
      baseVars.REACT_APP_COGNITO_CLIENT_ID = props.cognitoClientId;
    }
    
    // Merge with custom variables (custom vars take precedence)
    return { ...baseVars, ...(props.environmentVariables || {}) };
  }

  /**
   * Default build specification for common SPA frameworks.
   * Returns a framework-specific build spec with appropriate commands,
   * artifact directories, and cache configuration.
   *
   * @param framework - The SPA framework type (defaults to 'generic')
   */
  private defaultBuildSpec(framework?: SpaFramework): codebuild.BuildSpec {
    return codebuild.BuildSpec.fromObjectToYaml(this.getBuildSpecObject(framework || 'generic'));
  }

  /**
   * Returns the build spec object for the specified framework.
   * Each framework has optimized settings:
   * - React: artifacts in `build/`
   * - Vue: artifacts in `dist/`
   * - Angular: production build flag, artifacts in `dist/`
   * - Generic: standard npm build, artifacts in `dist/`
   *
   * All frameworks include `node_modules/**\/*` caching for improved build performance.
   */
  private getBuildSpecObject(framework: SpaFramework): Record<string, any> {
    const buildCommands: Record<SpaFramework, string[]> = {
      react: ['npm run build'],
      vue: ['npm run build'],
      angular: ['npm run build -- --configuration production'],
      generic: ['npm run build'],
    };

    const baseDirectory: Record<SpaFramework, string> = {
      react: 'build',
      vue: 'dist',
      angular: 'dist',
      generic: 'dist',
    };

    return {
      version: 1,
      frontend: {
        phases: {
          preBuild: {
            commands: ['npm ci'],
          },
          build: {
            commands: buildCommands[framework],
          },
        },
        artifacts: {
          baseDirectory: baseDirectory[framework],
          files: ['**/*'],
        },
        cache: {
          paths: ['node_modules/**/*'],
        },
      },
    };
  }

  /**
   * Configure SPA routing, redirect rules, and custom error page handling.
   *
   * This method sets up Amplify custom rules to support client-side routing in Single Page
   * Applications. SPAs handle routing on the client side (via libraries like React Router,
   * Vue Router, or Angular Router), so all navigation requests that don't correspond to
   * actual static files must be rewritten to serve `index.html`.
   *
   * **How SPA Routing Works (Req 10.1):**
   *
   * The first rule uses a regex pattern to match all URL paths that:
   * - Do not contain a file extension (e.g., `/dashboard`, `/users/123`)
   * - OR have an extension that is NOT a known static asset type
   *
   * These requests are rewritten (HTTP 200) to serve `/index.html`, allowing the
   * client-side router to handle the path.
   *
   * **Hash-Based Routing Support (Req 10.2):**
   *
   * Hash-based routing (e.g., `/#/dashboard`, `/#/users/123`) works automatically
   * without any server-side configuration. The hash fragment (`#...`) is never sent
   * to the server per HTTP specification (RFC 3986 §3.5), so the server always receives
   * a request for the root path (`/`). No additional rewrite rules are needed for
   * frameworks using `HashRouter` (React), `createWebHashHistory` (Vue), or
   * `HashLocationStrategy` (Angular).
   *
   * **Custom Error Pages (Req 10.3):**
   *
   * - 404 errors: Caught by the `/<*>` pattern with NOT_FOUND_REWRITE status, serving
   *   `index.html` so the client-side router can display a "not found" page.
   * - 403 errors: Handled similarly to 404s. When CloudFront returns a 403 (e.g.,
   *   attempting to access a directory listing or restricted path), it's rewritten to
   *   serve `index.html` for client-side handling.
   *
   * **Framework-Specific Notes (Req 10.5):**
   *
   * | Framework | Router Library       | History Mode         | Config Needed         |
   * |-----------|---------------------|---------------------|-----------------------|
   * | React     | react-router-dom    | `BrowserRouter`     | None (handled here)   |
   * | React     | react-router-dom    | `HashRouter`        | None (hash never sent)|
   * | Vue       | vue-router          | `createWebHistory`  | None (handled here)   |
   * | Vue       | vue-router          | `createWebHashHistory` | None (hash never sent)|
   * | Angular   | @angular/router     | `PathLocationStrategy` | None (handled here)|
   * | Angular   | @angular/router     | `HashLocationStrategy` | None (hash never sent)|
   *
   * For all frameworks using browser history (push state) routing, these rewrite rules
   * ensure that direct navigation, page refresh, and bookmark access work correctly.
   * The SPA's client-side router inspects `window.location.pathname` and renders the
   * appropriate component.
   *
   * **Static Asset File Extensions Excluded from Rewriting:**
   *
   * The regex excludes requests for files with these extensions from being rewritten:
   * `.css`, `.gif`, `.ico`, `.jpg`, `.js`, `.png`, `.txt`, `.svg`, `.woff`, `.woff2`,
   * `.ttf`, `.map`, `.json`
   *
   * These are served directly from the build output directory with appropriate cache headers.
   */
  private configureSPARouting(): void {
    // SPA routing rule - all non-file requests rewrite to index.html (Req 10.1).
    // The regex matches paths without a file extension OR paths with an extension
    // that is not a known static asset type.
    this.app.addCustomRule({
      source: '</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>',
      target: '/index.html',
      status: amplify.RedirectStatus.REWRITE,
    });

    // Custom 404 handling - catch-all for paths not matched by any other rule (Req 10.3).
    // Returns index.html with a 200 status so the SPA router can render a "not found" view.
    this.app.addCustomRule({
      source: '/<*>',
      target: '/index.html',
      status: amplify.RedirectStatus.NOT_FOUND_REWRITE,
    });

    // Custom 403 handling - when CloudFront returns a 403 Forbidden (e.g., direct access
    // to a path that maps to a directory or restricted resource), rewrite to serve the SPA
    // for client-side handling (Req 10.3).
    this.app.addCustomRule({
      source: '/<*>',
      target: '/index.html',
      status: '404-200' as unknown as amplify.RedirectStatus,
      condition: '403',
    });
  }

  /**
   * Build custom response headers for SPA static asset cache control (Req 10.4).
   *
   * Configures appropriate cache headers for different asset types:
   *
   * - **Hashed assets** (JS, CSS with content hash in filename): Long cache (1 year)
   *   with immutable directive. These files include a content hash in their filename
   *   (e.g., `main.a1b2c3d4.js`), so they can be safely cached indefinitely.
   *
   * - **Static assets** (images, fonts, icons): Medium cache (1 month). These files
   *   change less frequently but may not have content hashes in their names.
   *
   * - **index.html and other HTML**: No cache. The HTML entry point must always be
   *   fresh to ensure users load the latest JavaScript/CSS bundles.
   *
   * - **Service worker**: No cache. Service workers must not be cached to ensure
   *   updates propagate correctly.
   *
   * @returns Array of CustomResponseHeader configurations for the Amplify App
   */
  private static buildCacheHeaders(): amplify.CustomResponseHeader[] {
    return [
      // HTML files - must not be cached to ensure fresh bundle references
      {
        pattern: '*.html',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      },
      // Hashed JS and CSS bundles - immutable long-term cache (1 year)
      {
        pattern: '/static/**',
        headers: {
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      },
      // Image assets - medium-term cache (30 days)
      {
        pattern: '*.{gif,jpg,jpeg,png,svg,ico,webp}',
        headers: {
          'Cache-Control': 'public, max-age=2592000',
        },
      },
      // Font files - long-term cache (1 year) since fonts rarely change
      {
        pattern: '*.{woff,woff2,ttf,eot}',
        headers: {
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      },
      // Service worker - must not be cached
      {
        pattern: '/service-worker.js',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
        },
      },
      // Security headers - enforce HTTPS via HSTS (Req 8.2).
      // Strict-Transport-Security instructs browsers to only access the site via HTTPS
      // for the specified duration (1 year). includeSubDomains ensures all subdomains
      // (e.g., dev.pahoy.online) are also HTTPS-only. This complements TLS 1.2+
      // enforcement at the CloudFront/Amplify layer.
      {
        pattern: '*',
        headers: {
          'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
        },
      },
    ];
  }

  /**
   * Returns the Route 53 record types that Amplify will create based on the domain configuration.
   *
   * - Root domain (no subdomain): Amplify creates A (IPv4) and AAAA (IPv6) alias records
   *   pointing to the CloudFront distribution. Alias records are required because CNAME
   *   records are not allowed at the zone apex per DNS specification (RFC 1034).
   * - Subdomain: Amplify creates a CNAME record pointing to the Amplify app's distribution URL.
   *   CNAME is standard for subdomains and maps the canonical name to the target.
   *
   * @param subdomain - The effective subdomain (undefined or empty string = root domain)
   * @returns Array of DNS record types that will be created
   */
  private getDomainRecordTypes(subdomain: string | undefined): ('A' | 'AAAA' | 'CNAME')[] {
    if (!subdomain || subdomain === '') {
      // Root domain requires A and AAAA alias records (CNAME not allowed at zone apex)
      return ['A', 'AAAA'];
    }
    // Subdomains use CNAME to point to the Amplify distribution URL
    return ['CNAME'];
  }
}