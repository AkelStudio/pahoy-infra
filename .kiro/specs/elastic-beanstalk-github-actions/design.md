# Design Document: Elastic Beanstalk + GitHub Actions OIDC

## Overview

This design adds two new CDK constructs and integrates them into the existing PaHoyInfraStack to provision:

1. An Elastic Beanstalk application and single-instance environment running Python 3/Django in the existing VPC's public subnets
2. A GitHub Actions OIDC provider and IAM role enabling credential-free deployments from a configurable repository
3. Security group rules allowing EB instances to reach the existing RDS PostgreSQL on port 5432
4. IAM roles (instance profile + service role) with appropriate managed policies and Secrets Manager access
5. CloudFormation outputs consumed by the GitHub Actions deployment workflow

The design follows the existing project conventions: dedicated construct files under `lib/constructs/`, props interfaces for configuration, and composition in the main stack.

## Architecture

```mermaid
graph TD
    subgraph "PaHoyInfraStack"
        subgraph "Existing"
            VPC[VPC - public + isolated subnets]
            RDS[RDS PostgreSQL - isolated subnet]
            RDS_SG[RDS Security Group]
            DB_Secret[Secrets Manager - DB Credentials]
        end

        subgraph "New: ElasticBeanstalk Construct"
            EB_App[CfnApplication]
            EB_Env[CfnEnvironment]
            EB_SG[Security Group - EB Instances]
            EB_InstanceProfile[Instance Profile]
            EB_InstanceRole[Instance Role]
            EB_ServiceRole[Service Role]
        end

        subgraph "New: GitHubOidc Construct"
            OIDC_Provider[IAM OIDC Provider]
            GH_Role[GitHub Actions IAM Role]
        end
    end

    subgraph "External"
        GH[GitHub Actions Workflow]
    end

    GH -->|"AssumeRoleWithWebIdentity"| GH_Role
    GH_Role -->|"EB deploy permissions"| EB_App
    GH_Role -->|"S3 upload artifacts"| EB_Env

    EB_Env -->|"runs in"| VPC
    EB_SG -->|"ingress 5432"| RDS_SG
    EB_InstanceRole -->|"secretsmanager:GetSecretValue"| DB_Secret

    EB_Env -.->|"uses"| EB_InstanceProfile
    EB_Env -.->|"uses"| EB_ServiceRole
```

## Components and Interfaces

### Component 1: `PaHoyElasticBeanstalkConstruct` (`lib/constructs/elastic-beanstalk.ts`)

Encapsulates the EB application, environment, security group, instance profile, and service role.

```typescript
export interface PaHoyElasticBeanstalkProps {
  readonly vpc: ec2.IVpc;
  readonly dbSecurityGroup: ec2.ISecurityGroup;
  readonly dbSecret: secretsmanager.ISecret;
  readonly applicationName?: string;  // default: 'pahoy-app'
  readonly environmentName?: string;  // default: 'pahoy-env'
}

export class PaHoyElasticBeanstalkConstruct extends Construct {
  public readonly application: elasticbeanstalk.CfnApplication;
  public readonly environment: elasticbeanstalk.CfnEnvironment;
  public readonly instanceSecurityGroup: ec2.SecurityGroup;
  public readonly instanceProfile: iam.CfnInstanceProfile;
  public readonly serviceRole: iam.Role;
}
```

**Key design decisions:**

- Uses L1 `CfnApplication` and `CfnEnvironment` constructs because CDK has no L2 abstractions for Elastic Beanstalk.
- Creates a dedicated security group for EB instances and adds an ingress rule on the RDS security group (received as a prop) to allow port 5432 traffic from it.
- The instance role receives a scoped policy granting `secretsmanager:GetSecretValue` on the specific DB secret ARN, plus the `AWSElasticBeanstalkWebTier` and `AWSElasticBeanstalkWorkerTier` managed policies.
- The service role receives `AWSElasticBeanstalkEnhancedHealth` and `AWSElasticBeanstalkManagedUpdatesCustomerRolePolicy` managed policies, with `elasticbeanstalk.amazonaws.com` as the trusted service principal.
- Environment option settings configure VPC placement (public subnets), instance type, security group, instance profile, and service role.

### Component 2: `PaHoyGitHubOidcConstruct` (`lib/constructs/github-oidc.ts`)

Encapsulates the GitHub Actions OIDC provider and the deployment IAM role.

```typescript
export interface PaHoyGitHubOidcProps {
  readonly githubOrg: string;           // e.g. 'my-org'
  readonly githubRepo: string;          // e.g. 'pahoy-backend'
  readonly githubBranchPattern?: string; // default: 'main'
  readonly ebApplicationName: string;
  readonly ebEnvironmentName: string;
}

export class PaHoyGitHubOidcConstruct extends Construct {
  public readonly oidcProvider: iam.OpenIdConnectProvider;
  public readonly deployRole: iam.Role;
}
```

**Key design decisions:**

- Uses the CDK L2 `iam.OpenIdConnectProvider` construct with `url: 'https://token.actions.githubusercontent.com'` and `clientIds: ['sts.amazonaws.com']`.
- The thumbprint for GitHub's OIDC endpoint is provided explicitly. CDK can auto-fetch thumbprints, but providing it avoids network calls during synthesis.
- The deploy role trust policy uses `iam.OpenIdConnectPrincipal` with a `StringLike` condition on `token.actions.githubusercontent.com:sub` matching `repo:{org}/{repo}:ref:refs/heads/{branch}`.
- Deployment permissions are scoped to the specific EB application and environment, plus the Elastic Beanstalk S3 bucket for artifact uploads.

### Component 3: Stack Modifications (`lib/pahoy-infra-stack.ts`)

The stack file gains:
- New props: `githubOrg`, `githubRepo`, `githubBranch` (optional)
- Validation: throws if `githubOrg` or `githubRepo` are empty/missing
- Instantiation of both new constructs
- CfnOutput entries for: role ARN, EB app name, EB env name, AWS region

### Component 4: Entry Point Modifications (`bin/pahoy-infra.ts`)

The entry point reads two additional CDK context values:
- `githubOrg` — required
- `githubRepo` — required
- `githubBranch` — optional, defaults to `'main'`

These are passed into the stack props.

## Data Models

### EB Environment Option Settings

The `CfnEnvironment` is configured through `optionSettings`. The key settings:

| Namespace | Option | Value |
|-----------|--------|-------|
| `aws:ec2:vpc` | `VPCId` | VPC ID |
| `aws:ec2:vpc` | `Subnets` | Public subnet IDs (comma-separated) |
| `aws:ec2:vpc` | `AssociatePublicIpAddress` | `true` |
| `aws:autoscaling:launchconfiguration` | `IamInstanceProfile` | Instance profile name |
| `aws:autoscaling:launchconfiguration` | `SecurityGroups` | EB security group ID |
| `aws:autoscaling:launchconfiguration` | `InstanceType` | `t3.micro` |
| `aws:elasticbeanstalk:environment` | `EnvironmentType` | `SingleInstance` |
| `aws:elasticbeanstalk:environment` | `ServiceRole` | Service role ARN |

### IAM Policy Structures

**GitHub Actions Role Policy (inline):**
```json
{
  "Effect": "Allow",
  "Action": [
    "elasticbeanstalk:CreateApplicationVersion",
    "elasticbeanstalk:UpdateEnvironment",
    "elasticbeanstalk:DescribeEnvironments",
    "elasticbeanstalk:DescribeApplicationVersions",
    "elasticbeanstalk:DescribeEvents"
  ],
  "Resource": [
    "arn:aws:elasticbeanstalk:<region>:<account>:application/<app-name>",
    "arn:aws:elasticbeanstalk:<region>:<account>:environment/<app-name>/<env-name>",
    "arn:aws:elasticbeanstalk:<region>:<account>:applicationversion/<app-name>/*"
  ]
}
```

Additionally, S3 permissions for the EB storage bucket:
```json
{
  "Effect": "Allow",
  "Action": [
    "s3:PutObject",
    "s3:GetObject",
    "s3:GetBucketLocation"
  ],
  "Resource": [
    "arn:aws:s3:::elasticbeanstalk-<region>-<account>",
    "arn:aws:s3:::elasticbeanstalk-<region>-<account>/*"
  ]
}
```

**Instance Role Policy (for Secrets Manager):**
```json
{
  "Effect": "Allow",
  "Action": [
    "secretsmanager:GetSecretValue",
    "secretsmanager:DescribeSecret"
  ],
  "Resource": "<db-secret-arn>"
}
```

### Trust Policy for GitHub Actions Role

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {
      "Federated": "<oidc-provider-arn>"
    },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
      },
      "StringLike": {
        "token.actions.githubusercontent.com:sub": "repo:<org>/<repo>:ref:refs/heads/<branch>"
      }
    }
  }]
}
```

## Error Handling

| Scenario | Handling |
|----------|----------|
| `githubOrg` or `githubRepo` is missing/empty | Stack constructor throws with descriptive error message during synthesis |
| VPC has no public subnets | CDK synthesis fails at `vpc.selectSubnets()`—caught by standard CDK error reporting |
| RDS security group not available | Compilation error—props require `dbSecurityGroup` |
| DB secret not available | Compilation error—props require `dbSecret` |
| Invalid EB platform solution stack | CloudFormation deployment fails with descriptive error; the platform string is a known constant |

## Testing Strategy

Since this feature is entirely Infrastructure as Code (AWS CDK), property-based testing is NOT appropriate. CDK constructs are declarative configuration—they produce CloudFormation templates. The correct testing strategies are:

### CDK Assertion Tests (Unit Tests)

Use `aws-cdk-lib/assertions` to validate the synthesized CloudFormation template:

- **Template.hasResourceProperties()** — verify that resources exist with expected configurations
- **Template.resourceCountIs()** — verify expected resource counts
- **Template.hasOutput()** — verify CloudFormation outputs exist

**Test coverage per requirement:**

| Requirement | Test Approach |
|-------------|---------------|
| Req 1: EB App + Environment | Assert `AWS::ElasticBeanstalk::Application` and `AWS::ElasticBeanstalk::Environment` exist with correct properties |
| Req 2: Security Groups | Assert security group ingress rule on port 5432 from EB SG to RDS SG |
| Req 3: OIDC Provider | Assert `AWS::IAM::OIDCProvider` with correct URL and client IDs |
| Req 4: GH Actions Role | Assert IAM role trust policy has OIDC principal with sub condition; assert inline policy actions |
| Req 5: Instance Profile + Service Role | Assert instance profile, instance role with managed policies, service role with managed policies |
| Req 6: Outputs | Assert CfnOutputs for role ARN, app name, env name, region |
| Req 7: Configurable repo | Assert role condition uses configured org/repo/branch; test error on missing values |

### Validation Tests

- Test that stack synthesis fails with a clear error when `githubOrg` is empty
- Test that stack synthesis fails with a clear error when `githubRepo` is empty
- Test that default branch pattern is applied when `githubBranch` is omitted

### Test File Organization

- `test/elastic-beanstalk.test.ts` — tests for the EB construct in isolation
- `test/github-oidc.test.ts` — tests for the OIDC construct in isolation
- `test/stack.test.ts` — integration tests verifying both constructs wired into the stack (update existing file)

All tests use Jest with `@aws-cdk/assertions`, matching the existing test setup in `jest.config.js`.
