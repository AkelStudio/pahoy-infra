# Design Document: Amplify SPA Route53 Integration

## Overview

This design document describes the implementation of AWS Amplify Hosting integration for deploying a Single Page Application (SPA) from a GitHub repository and serving it from the existing Route 53 hosted zone `pahoy.online`. The SPA will serve as the frontend for the PaHoy application, accessible via the root domain or a subdomain, while the backend API continues to be served from Elastic Beanstalk at `api.pahoy.online`.

### Design Goals

1. **Seamless Integration**: Integrate Amplify Hosting into existing CDK infrastructure with minimal disruption
2. **Automated Deployments**: Enable continuous deployment from GitHub repository to production
3. **Domain Management**: Leverage existing Route 53 hosted zone for custom domain configuration
4. **Environment Consistency**: Follow existing project patterns for constructs, naming, and configuration
5. **SPA Optimization**: Configure Amplify for optimal SPA performance with proper routing and caching
6. **Free Tier Optimization**: Try to mantain changes within Free Tier utilization 

### Non-Goals

1. **Backend API Changes**: The backend API at `api.pahoy.online` remains unchanged
2. **Database Schema Modifications**: No changes to the existing PostgreSQL database schema
3. **Authentication Overhaul**: Existing Cognito authentication flow remains in place
4. **Build Tooling Replacement**: GitHub repository maintains its existing build configuration

## Architecture

### System Context Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                         PaHoy Infrastructure Stack                   │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌───────────┐  │
│  │ Networking  │  │  Database   │  │    Auth     │  │   EB      │  │
│  │   (VPC)     │  │ (RDS Post-  │  │  (Cognito)  │  │ (Python   │  │
│  │             │  │    greSQL)  │  │             │  │  Backend) │  │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘  └─────┬─────┘  │
│         │                │                 │               │        │
│  ┌──────┴──────┐  ┌─────┴──────┐  ┌───────┴──────┐  ┌─────┴─────┐  │
│  │    DNS      │  │   GitHub   │  │   Billing    │  │  Amplify  │  │
│  │ (Route 53)  │  │   (OIDC)   │  │ (Budgets &   │  │  (SPA)    │  │
│  │             │  │            │  │   Alerts)    │  │           │  │
│  └──────┬──────┘  └────────────┘  └──────────────┘  └─────┬─────┘  │
│         │                                                   │        │
│  ┌──────┴──────────────────────────────────────────────────┴──────┐  │
│  │                    Route 53 Hosted Zone                         │  │
│  │                       pahoy.online                              │  │
│  │                                                                 │  │
│  │  ┌──────────────────┐    ┌──────────────────┐                   │  │
│  │  │ api.pahoy.online │    │ pahoy.online     │                   │  │
│  │  │   (CNAME to EB)  │    │ or app.pahoy.    │                   │  │
│  │  │                  │    │ online (Amplify) │                   │  │
│  │  └──────────────────┘    └──────────────────┘                   │  │
│  └──────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

### Architectural Decisions

1. **Amplify Placement**: Amplify construct will be instantiated after DNS construct and before output generation to ensure domain references are available
2. **Domain Strategy**: Support both root domain (`pahoy.online`) and subdomain (`app.pahoy.online`) configurations
3. **GitHub Integration**: Use Amplify's built-in GitHub App integration for repository access and webhook management
4. **Certificate Management**: Leverage AWS Certificate Manager (ACM) integrated with Amplify for automatic SSL/TLS certificate provisioning
5. **Environment Variables**: Inject backend API URL and other configuration as build-time and runtime environment variables

### Data Flow

1. **Code Push**: Developer pushes code to GitHub repository → GitHub webhook triggers Amplify build
2. **Build Process**: Amplify clones repository, executes build commands, produces static assets
3. **Deployment**: Static assets deployed to Amplify hosting with CloudFront distribution
4. **DNS Resolution**: Route 53 records point domain to Amplify distribution
5. **User Access**: User visits `pahoy.online` → Route 53 → CloudFront → SPA served

## Components and Interfaces

### PaHoyAmplifyConstruct

**Location**: `lib/constructs/amplify.ts`

**Purpose**: Creates and configures AWS Amplify Hosting app for SPA deployment with GitHub integration and custom domain.

**Interface**:
```typescript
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
   */
  readonly domainName?: string;
  
  /**
   * Subdomain prefix (optional, e.g., 'app' for app.pahoy.online)
   */
  readonly subdomain?: string;
  
  /**
   * GitHub branch to monitor (default: 'main')
   */
  readonly branch?: string;
  
  /**
   * Environment (development/production) for configuration overrides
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
   */
  readonly apiEndpoint?: string;
}
```

**Public Properties**:
- `app`: `amplify.App` - The created Amplify application
- `domain`: `amplify.Domain` - The custom domain configuration
- `branch`: `amplify.Branch` - The main deployment branch

### Stack Integration

**Location**: `lib/pahoy-infra-stack.ts`

**Integration Point**: Amplify construct will be instantiated between DNS and GitHub OIDC constructs:

```typescript
// In PaHoyInfraStack constructor:
this.dns = new PaHoyDnsConstruct(this, 'Dns', { /* ... */ });

this.amplify = new PaHoyAmplifyConstruct(this, 'Amplify', {
  githubOwner: props.githubOrg,
  githubRepo: 'pahoy-spa', // Or configurable
  domainName: 'pahoy.online',
  environment: props.environment,
  hostedZone: this.dns.hostedZone,
  apiEndpoint: `https://api.pahoy.online`,
});

this.githubOidc = new PaHoyGitHubOidcConstruct(this, 'GitHubOidc', { /* ... */ });
```

**Stack Outputs**:
- `PaHoySpaUrl`: The SPA URL (e.g., `https://pahoy.online`)
- `PaHoyAmplifyAppId`: Amplify App ID for reference in other systems
- `PaHoyAmplifyDomainStatus`: Domain verification and provisioning status

### Dependencies

**AWS CDK Modules Required**:
- `aws-cdk-lib/aws-amplify-alpha` (or stable if available)
- `aws-cdk-lib/aws-route53`
- `aws-cdk-lib/aws-certificatemanager`
- `aws-cdk-lib/aws-iam`

**External Dependencies**:
- Existing Route 53 hosted zone (`Z028586932K1LAHMW95VE`)
- GitHub repository with SPA source code
- Backend API at `api.pahoy.online`

## Data Models

### Environment Variables Model

```typescript
interface SPAEnvironmentVariables {
  // Required for backend connectivity
  REACT_APP_API_URL: string;
  
  // Optional for AWS SDK configuration
  AWS_REGION?: string;
  
  // Optional for authentication
  REACT_APP_COGNITO_USER_POOL_ID?: string;
  REACT_APP_COGNITO_CLIENT_ID?: string;
  
  // Custom variables from construct props
  [key: string]: string;
}
```

### Build Specification Model

**Default Build Spec (React/Vue/Angular)**:
```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build
  artifacts:
    baseDirectory: dist
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
```

**Customizable Aspects**:
- Build commands (`npm run build`, `yarn build`, etc.)
- Artifact directory (`dist`, `build`, `out`)
- Environment variable injection
- Cache configuration

### Domain Configuration Model

```typescript
interface DomainConfiguration {
  // Full domain name (e.g., 'pahoy.online' or 'app.pahoy.online')
  fullDomain: string;
  
  // Subdomain if applicable (e.g., 'app')
  subdomain?: string;
  
  // Root domain (e.g., 'pahoy.online')
  rootDomain: string;
  
  // Route 53 record types required
  recordTypes: ('A' | 'AAAA' | 'CNAME')[];
  
  // SSL certificate status
  certificateStatus: 'PENDING' | 'ISSUED' | 'FAILED';
}
```

## Error Handling

### Construct-Level Errors

1. **Missing Required Properties**:
   - GitHub owner/repository not provided
   - Hosted zone reference missing
   - Validation with clear error messages

2. **GitHub Connection Failures**:
   - OAuth permissions insufficient
   - Repository not found or inaccessible
   - Graceful error reporting with remediation steps

3. **Domain Configuration Errors**:
   - Domain already in use by another Amplify app
   - Route 53 zone permissions insufficient
   - SSL certificate provisioning failures

### Deployment-Time Errors

1. **Build Failures**:
   - Amplify configured to halt deployment on build failure
   - Notifications sent via configured channels
   - Build logs accessible for debugging

2. **Domain Verification Failures**:
   - Automatic retry with exponential backoff
   - Clear status reporting in CDK outputs
   - Manual intervention guidance if automatic resolution fails

### Recovery Strategies

1. **Rollback Mechanism**: Amplify maintains previous working deployment
2. **Manual Override**: Ability to manually trigger redeployment of known good version
3. **Monitoring**: Integration with existing billing/alerting infrastructure for failure notifications

## Testing Strategy

### Infrastructure as Code Testing Approach

**Note**: Since this is an Infrastructure as Code (IaC) feature using AWS CDK, **property-based testing (PBT) is NOT appropriate**. IaC is declarative configuration, not a function with inputs/outputs. Instead, we use the following testing strategies:

### 1. Snapshot Tests

**Purpose**: Verify CDK synthesis produces expected CloudFormation templates

**Implementation**:
```typescript
// test/amplify.test.ts
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoyAmplifyConstruct } from '../lib/constructs/amplify';
import * as route53 from 'aws-cdk-lib/aws-route53';

test('Amplify construct creates expected resources', () => {
  const stack = new cdk.Stack();
  const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
    hostedZoneId: 'test-zone-id',
    zoneName: 'test.example.com',
  });
  
  new PaHoyAmplifyConstruct(stack, 'TestAmplify', {
    githubOwner: 'test-owner',
    githubRepo: 'test-repo',
    hostedZone,
  });
  
  const template = Template.fromStack(stack);
  
  // Verify Amplify App resource
  template.hasResourceProperties('AWS::Amplify::App', {
    Name: 'pahoy-spa-app',
    Repository: 'https://github.com/test-owner/test-repo',
  });
  
  // Verify IAM Role for Amplify
  template.hasResourceProperties('AWS::IAM::Role', {
    AssumeRolePolicyDocument: {
      Statement: [{
        Action: 'sts:AssumeRole',
        Effect: 'Allow',
        Principal: {
          Service: 'amplify.amazonaws.com',
        },
      }],
    },
  });
});
```

**Test Coverage**:
- Amplify App creation with correct GitHub repository
- IAM role configuration with appropriate permissions
- Custom domain setup with Route 53 integration
- Environment variable injection
- Build specification configuration

### 2. Integration Tests

**Purpose**: Verify end-to-end functionality in a sandbox environment

**Implementation**:
```typescript
// test/integration/amplify-integration.test.ts
describe('Amplify Integration', () => {
  test('Domain verification completes successfully', async () => {
    // Deploy test stack with Amplify construct
    // Wait for domain verification status
    // Verify domain is accessible
    // Clean up test resources
  });
  
  test('Build triggers on code push', async () => {
    // Simulate GitHub webhook
    // Verify Amplify build starts
    // Check build completion status
  });
});
```

**Test Scenarios**:
- Domain verification and SSL certificate provisioning
- GitHub webhook integration and build triggering
- Environment variable availability at runtime
- SPA routing and redirect configuration

### 3. Policy/Compliance Checks

**Purpose**: Ensure security and compliance requirements are met

**Implementation**:
```typescript
// test/compliance/amplify-compliance.test.ts
import { Annotations, Match } from 'aws-cdk-lib/assertions';

test('Amplify app has secure configuration', () => {
  const stack = new cdk.Stack();
  // ... construct setup
  
  // Check for security best practices
  Annotations.fromStack(stack).hasNoWarning('/TestAmplify', Match.stringLikeRegexp('.*insecure.*'));
  
  // Verify IAM least privilege
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Effect: 'Allow',
          Action: Match.arrayWith(['amplify:GetApp', 'amplify:GetBranch']),
        }),
      ]),
    },
  });
});
```

**Compliance Checks**:
- IAM least privilege principle
- Secure SSL/TLS configuration
- Appropriate logging and monitoring
- Resource naming and tagging standards

### 4. Example-Based Unit Tests

**Purpose**: Test specific behaviors and edge cases

**Implementation**:
```typescript
// test/unit/amplify-props.test.ts
test('Construct validates required props', () => {
  expect(() => {
    new PaHoyAmplifyConstruct(stack, 'Test', {
      // Missing required props
    });
  }).toThrow('githubOwner is required');
});

test('Environment-specific configuration', () => {
  const devConstruct = new PaHoyAmplifyConstruct(stack, 'Dev', {
    githubOwner: 'test',
    githubRepo: 'test',
    hostedZone,
    environment: 'development',
  });
  
  const prodConstruct = new PaHoyAmplifyConstruct(stack, 'Prod', {
    githubOwner: 'test',
    githubRepo: 'test',
    hostedZone,
    environment: 'production',
  });
  
  // Verify different configurations for dev vs prod
  expect(devConstruct.app.autoBranchDeletion).toBe(true); // Clean up dev branches
  expect(prodConstruct.app.autoBranchDeletion).toBe(false); // Keep prod branches
});
```

**Test Cases**:
- Input validation and error handling
- Environment-specific configuration (dev vs prod)
- Default value assignment
- Property transformation logic

### Test Execution Strategy

1. **Local Development**: Run snapshot tests with `npm test`
2. **CI/CD Pipeline**: 
   - Run all tests on pull requests
   - Deploy integration tests to sandbox environment
   - Run compliance checks before production deployment
3. **Production Verification**: 
   - Smoke test after deployment
   - Monitor domain verification status
   - Verify SPA accessibility

### Testing Library Configuration

**Primary Testing Framework**: Jest (already configured in project)
**Assertion Library**: AWS CDK Assertions (`@aws-cdk/assertions`)
**Integration Testing**: AWS CDK Integ Tests or custom AWS SDK calls
**Mocking**: Jest mocks for AWS SDK calls where appropriate

## Implementation Details

### Requirement 1: Create Amplify Hosting App

**Implementation**:
```typescript
// In PaHoyAmplifyConstruct constructor
this.app = new amplify.App(this, 'AmplifyApp', {
  appName: `pahoy-spa-${props.environment || 'production'}`,
  sourceCodeProvider: new amplify.GitHubSourceCodeProvider({
    owner: props.githubOwner,
    repository: props.githubRepo,
    oauthToken: cdk.SecretValue.secretsManager('PaHoyGitHubToken'),
  }),
  autoBranchDeletion: props.environment === 'development',
  environmentVariables: this.buildEnvironmentVariables(props),
  buildSpec: props.buildSpec || this.defaultBuildSpec(),
});

this.branch = this.app.addBranch('main', {
  branchName: props.branch || 'main',
  stage: props.environment === 'production' ? 'PRODUCTION' : 'DEVELOPMENT',
});
```

### Requirement 2: GitHub Repository Connection

**Implementation**:
- Use Amplify's built-in GitHub App integration
- Store OAuth token in AWS Secrets Manager for security
- Configure webhook permissions for the specific repository and branch
- Implement error handling for connection failures with clear messages

### Requirement 3: Route 53 Integration

**Implementation**:
```typescript
const domainName = props.subdomain 
  ? `${props.subdomain}.${props.domainName || 'pahoy.online'}`
  : props.domainName || 'pahoy.online';

this.domain = this.app.addDomain('CustomDomain', {
  domainName,
  subDomains: props.subdomain ? [
    {
      branch: this.branch,
      prefix: props.subdomain,
    }
  ] : undefined,
});

// Automatically creates Route 53 records
new amplify.CfnDomainAssociation(this, 'DomainAssociation', {
  appId: this.app.appId,
  domainName,
  subDomainSettings: [{
    branchName: this.branch.branchName,
    prefix: props.subdomain || '',
  }],
});
```

### Requirement 4: SPA Build Settings

**Implementation**:
- Provide default build spec for common frameworks (React, Vue, Angular)
- Allow override via `buildSpec` property
- Configure environment variable injection
- Set up build caching for performance
- Configure build failure notifications

### Requirement 5: Stack Integration

**Implementation**:
- Add `amplify` property to `PaHoyInfraStack`
- Instantiate after DNS construct (requires hosted zone reference)
- Pass GitHub org/repo from stack props
- Export SPA URL and Amplify App ID as CloudFormation outputs

### Requirement 6: Construct Structure

**Implementation**:
- Follow existing pattern: `PaHoy[Name]Construct` in `lib/constructs/[name].ts`
- Export `PaHoyAmplifyConstruct` class and `PaHoyAmplifyProps` interface
- Use same module imports pattern as other constructs
- Expose public readonly properties for created resources

### Requirement 7: Environment Variables

**Implementation**:
```typescript
private buildEnvironmentVariables(props: PaHoyAmplifyProps): Record<string, string> {
  const baseVars = {
    REACT_APP_API_URL: props.apiEndpoint || 'https://api.pahoy.online',
    AWS_REGION: cdk.Stack.of(this).region,
  };
  
  // Add Cognito variables if auth construct is available
  if (props.cognitoUserPoolId && props.cognitoClientId) {
    baseVars.REACT_APP_COGNITO_USER_POOL_ID = props.cognitoUserPoolId;
    baseVars.REACT_APP_COGNITO_CLIENT_ID = props.cognitoClientId;
  }
  
  // Merge with custom variables
  return { ...baseVars, ...(props.environmentVariables || {}) };
}
```

### Requirement 8: Monitoring and Alerts

**Implementation**:
- Configure Amplify build notifications
- Integrate with existing CloudWatch monitoring
- Set up IAM permissions following least privilege
- Implement error handling for domain verification failures
- Follow project resource naming and tagging conventions

### Requirement 9: Multiple Environments

**Implementation**:
```typescript
// Environment-specific configuration
const envConfig = {
  development: {
    branch: 'develop',
    subdomain: 'dev',
    autoBranchDeletion: true,
  },
  production: {
    branch: 'main',
    subdomain: undefined, // Use root domain
    autoBranchDeletion: false,
  },
}[props.environment || 'production'];
```

### Requirement 10: SPA Routing

**Implementation**:
```typescript
// Configure SPA routing in Amplify
this.app.addCustomRule({
  source: '</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>',
  target: '/index.html',
  status: amplify.RedirectStatus.REWRITE,
});

// Custom error pages
this.app.addCustomRule({
  source: '/<*>',
  target: '/index.html',
  status: amplify.RedirectStatus.NOT_FOUND_REWRITE,
});
```

## Deployment Pipeline Design

### CI/CD Pipeline Stages

1. **Source**: GitHub repository with SPA code
2. **Build**: Amplify automatically builds on code push
3. **Test**: 
   - Unit tests in repository
   - Integration tests against staging environment
   - Security scans and compliance checks
4. **Deploy**: 
   - Development: Auto-deploy to `dev.pahoy.online`
   - Production: Manual approval for `pahoy.online`
5. **Verify**: 
   - Health checks
   - Smoke tests
   - Monitoring alerts setup

### Environment Promotion

```
GitHub Feature Branch → Amplify Preview → dev.pahoy.online → pahoy.online
       ↓                      ↓               ↓                 ↓
   Development            Staging         Development      Production
```

### Rollback Strategy

1. **Automatic**: Amplify maintains previous successful deployment
2. **Manual**: Console or CLI to redeploy specific version
3. **Emergency**: Update Route 53 to point to backup static hosting

## Monitoring and Alerting Design

### Key Metrics

1. **Build Metrics**:
   - Build success/failure rate
   - Build duration percentiles
   - Deployment frequency

2. **Performance Metrics**:
   - SPA load time (LCP, FCP)
   - Error rate (JavaScript errors, 4xx/5xx responses)
   - Cache hit ratio

3. **Domain Metrics**:
   - SSL certificate expiration
   - Domain verification status
   - DNS resolution success rate

### Alerting Configuration

1. **Critical Alerts**:
   - Build failures in production
   - Domain verification failures
   - SSL certificate expiration < 7 days

2. **Warning Alerts**:
   - Build duration > 10 minutes
   - High error rate (> 1%)
   - Cache hit ratio < 80%

3. **Informational**:
   - Successful production deployments
   - Domain verification completed
   - Certificate renewed

### Integration with Existing Monitoring

- Use same CloudWatch dashboards as other infrastructure
- Integrate with existing billing alerts system
- Follow same notification channels (email, Slack, etc.)
- Consistent resource tagging for cost allocation

## Security Considerations

### IAM Permissions

1. **Amplify Service Role**: Least privilege access to:
   - S3 for artifact storage
   - CloudFront for distribution
   - Route 53 for DNS management
   - ACM for certificate management

2. **GitHub Integration**: 
   - Read-only repository access
   - Webhook management for specific repository
   - No write permissions to source code

### Data Protection

1. **Environment Variables**: 
   - No secrets in buildspec or source code
   - Use AWS Systems Manager Parameter Store or Secrets Manager
   - Encrypted at rest and in transit

2. **SSL/TLS**: 
   - Automatic certificate provisioning and renewal
   - TLS 1.2+ enforcement
   - HSTS headers configuration

### Compliance

1. **Resource Tagging**: Follow existing tagging strategy for cost tracking
2. **Audit Logging**: CloudTrail enabled for all Amplify API calls
3. **Access Control**: IAM policies restrict Amplify resource modifications

## Risks and Mitigations

### Technical Risks

1. **Domain Verification Failures**
   - **Risk**: SSL certificate provisioning fails
   - **Mitigation**: Manual verification option, clear error messages, retry logic

2. **GitHub Rate Limiting**
   - **Risk**: Too many builds trigger GitHub API limits
   - **Mitigation**: Implement build queuing, monitor API usage

3. **Build Performance**
   - **Risk**: Slow builds impact developer productivity
   - **Mitigation**: Configure build caching, optimize buildspec

### Operational Risks

1. **Deployment Failures**
   - **Risk**: Broken deployment takes down SPA
   - **Mitigation**: Automated rollback, maintain previous working version

2. **Cost Control**
   - **Risk**: Uncontrolled build minutes or data transfer costs
   - **Mitigation**: Set up billing alerts, monitor usage

### Security Risks

1. **Secret Exposure**
   - **Risk**: Environment variables exposed in build logs
   - **Mitigation**: Use AWS secrets manager, mask sensitive values

2. **Unauthorized Access**
   - **Risk**: Compromised GitHub account leads to unauthorized deployments
   - **Mitigation**: Require 2FA, review GitHub app permissions

## Dependencies and Constraints

### External Dependencies

1. **GitHub Repository**: Must exist and be accessible
2. **Route 53 Hosted Zone**: Must have correct permissions for Amplify
3. **AWS Services**: Amplify, Route 53, ACM, CloudFront, S3, IAM
4. **Backend API**: Must be available at `api.pahoy.online`

### Internal Dependencies

1. **DNS Construct**: Requires hosted zone reference
2. **Stack Configuration**: Requires GitHub org/repo from stack props
3. **Existing Patterns**: Must follow project's construct patterns and conventions

### Constraints

1. **AWS Region**: All resources must deploy to same region
2. **GitHub Permissions**: Repository owner must authorize GitHub App
3. **Domain Ownership**: Must verify domain ownership via Route 53
4. **CDK Version**: Must be compatible with existing CDK version

## Success Metrics

### Functional Success

1. **Deployment Success Rate**: > 99% of builds deploy successfully
2. **Domain Accessibility**: SPA accessible via custom domain within 15 minutes of deployment
3. **Build Time**: Average build time < 5 minutes

### Operational Success

1. **Uptime**: SPA availability > 99.9%
2. **Performance**: Page load time < 3 seconds
3. **Developer Experience**: Zero manual steps for deployment

### Business Success

1. **User Adoption**: SPA usage metrics show adoption
2. **Cost Efficiency**: Infrastructure costs within budget
3. **Maintainability**: Code follows existing patterns, easy to modify

## Appendix

### Default Build Specifications

**React**:
```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build
  artifacts:
    baseDirectory: build
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
```

**Vue**:
```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build
  artifacts:
    baseDirectory: dist
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
```

**Angular**:
```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build --prod
  artifacts:
    baseDirectory: dist/<project-name>
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
```

### Environment Variable Reference

| Variable | Purpose | Required | Default |
|----------|---------|----------|---------|
| `REACT_APP_API_URL` | Backend API endpoint | Yes | `https://api.pahoy.online` |
| `AWS_REGION` | AWS region for SDK | No | Current stack region |
| `REACT_APP_COGNITO_USER_POOL_ID` | Cognito User Pool ID | No | (from auth construct) |
| `REACT_APP_COGNITO_CLIENT_ID` | Cognito Client ID | No | (from auth construct) |

### Route 53 Record Types

| Record Type | Purpose | Required For |
|-------------|---------|--------------|
| A | IPv4 address | Root domain |
| AAAA | IPv6 address | Root domain |
| CNAME | Canonical name | Subdomains |

### Error Codes and Resolution

| Error Code | Description | Resolution |
|------------|-------------|------------|
| `DOMAIN_VERIFICATION_FAILED` | Domain ownership verification failed | Check Route 53 permissions, retry |
| `CERTIFICATE_PROVISIONING_FAILED` | SSL certificate creation failed | Verify domain configuration, contact support |
| `GITHUB_CONNECTION_FAILED` | GitHub repository inaccessible | Check OAuth token, repository permissions |
| `BUILD_FAILED` | SPA build process failed | Review build logs, fix code issues |

### Related Documentation

- [AWS Amplify CDK Constructs Reference](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-amplify-alpha-readme.html)
- [Route 53 Domain Verification](https://docs.aws.amazon.com/amplify/latest/userguide/custom-domains.html)
- [GitHub App Permissions](https://docs.github.com/en/developers/apps/building-github-apps/setting-permissions-for-github-apps)
- [Amplify Build Specification](https://docs.aws.amazon.com/amplify/latest/userguide/build-settings.html)