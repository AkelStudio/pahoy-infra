# Implementation Tasks: Elastic Beanstalk + GitHub Actions OIDC

## Task 1: EB Security Group and RDS ingress rule
- [x] Create `lib/constructs/elastic-beanstalk.ts` with the `PaHoyElasticBeanstalkProps` interface and `PaHoyElasticBeanstalkConstruct` class scaffold
- [x] Create a Security Group for EB instances in the VPC
- [x] Add ingress rule on `dbSecurityGroup` allowing TCP port 5432 from the EB security group
- _Requirements: 2.1, 2.2, 2.3_

## Task 2: EB Instance Role and Instance Profile
- [x] Create an IAM role for EB instances trusted by `ec2.amazonaws.com`
- [x] Attach `AWSElasticBeanstalkWebTier` and `AWSElasticBeanstalkWorkerTier` managed policies
- [x] Add inline policy granting `secretsmanager:GetSecretValue` and `secretsmanager:DescribeSecret` scoped to `dbSecret.secretArn`
- [x] Create a `CfnInstanceProfile` referencing the instance role
- _Requirements: 5.1, 5.2, 5.3, 5.4_

## Task 3: EB Service Role
- [x] Create an IAM service role trusted by `elasticbeanstalk.amazonaws.com`
- [x] Attach `AWSElasticBeanstalkEnhancedHealth` and `AWSElasticBeanstalkManagedUpdatesCustomerRolePolicy` managed policies
- _Requirements: 5.5, 5.6_

## Task 4: EB Application and Environment
- [x] Create a `CfnApplication` with configurable application name (default: `'pahoy-app'`)
- [x] Create a `CfnEnvironment` with option settings: VPC ID, public subnets, `AssociatePublicIpAddress=true`, `t3.micro`, `SingleInstance`, security group, instance profile, service role
- [x] Set the solution stack to 64bit Amazon Linux 2023 Python 3 platform
- [x] Expose public properties: `application`, `environment`, `instanceSecurityGroup`, `instanceProfile`, `serviceRole`
- _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

## Task 5: GitHub OIDC Provider
- [x] Create `lib/constructs/github-oidc.ts` with the `PaHoyGitHubOidcProps` interface and `PaHoyGitHubOidcConstruct` class scaffold
- [x] Create `iam.OpenIdConnectProvider` with URL `https://token.actions.githubusercontent.com`, client IDs `['sts.amazonaws.com']`, and GitHub OIDC thumbprint
- _Requirements: 3.1, 3.2, 3.3_

## Task 6: GitHub Actions Deploy Role
- [x] Create IAM role with `OpenIdConnectPrincipal` trust policy
- [x] Add `StringEquals` condition on `aud` = `sts.amazonaws.com`
- [x] Add `StringLike` condition on `sub` matching `repo:{org}/{repo}:ref:refs/heads/{branch}`
- [x] Attach inline policy with EB actions (`CreateApplicationVersion`, `UpdateEnvironment`, `DescribeEnvironments`, `DescribeApplicationVersions`, `DescribeEvents`) scoped to the application/environment resources
- [x] Attach inline policy with S3 actions (`PutObject`, `GetObject`, `GetBucketLocation`) on the EB bucket
- [x] Expose public properties: `oidcProvider`, `deployRole`
- _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

## Task 7: Stack integration — new props and validation
- [x] Extend `PaHoyInfraStackProps` with `githubOrg: string`, `githubRepo: string`, `githubBranch?: string`
- [x] Add validation: throw if `githubOrg` or `githubRepo` is missing/empty
- _Requirements: 7.1, 7.2, 7.3_

## Task 8: Stack integration — instantiate constructs
- [x] Import and instantiate `PaHoyElasticBeanstalkConstruct` passing VPC, RDS security group, and DB secret
- [x] Import and instantiate `PaHoyGitHubOidcConstruct` passing GitHub config and EB app/env names
- _Requirements: 1.6, 1.7, 2.3_

## Task 9: Stack outputs
- [x] Add `CfnOutput` for GitHub Actions role ARN
- [x] Add `CfnOutput` for EB application name
- [x] Add `CfnOutput` for EB environment name
- [x] Add `CfnOutput` for AWS region
- _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

## Task 10: Update entry point
- [x] Read `githubOrg` from CDK context / env var in `bin/pahoy-infra.ts`
- [x] Read `githubRepo` from CDK context / env var
- [x] Read `githubBranch` from CDK context (optional, default `'main'`)
- [x] Pass new values as stack props
- _Requirements: 7.1, 7.2_

## Task 11: Tests — EB construct
- [x] Create `test/elastic-beanstalk.test.ts`
- [x] Test EB Application and Environment resources exist
- [x] Test security group and RDS ingress rule on port 5432
- [x] Test instance profile with managed policies and Secrets Manager access
- [x] Test service role with correct managed policies
- [x] Test environment uses `t3.micro` and `SingleInstance`
- _Requirements: 1.1–1.7, 2.1–2.3, 5.1–5.6_

## Task 12: Tests — GitHub OIDC construct
- [x] Create `test/github-oidc.test.ts`
- [x] Test OIDC provider with correct URL and client IDs
- [x] Test deploy role trust policy with sub condition
- [x] Test deploy role EB and S3 permissions
- [x] Test default branch pattern when not specified
- _Requirements: 3.1–3.3, 4.1–4.6_

## Task 13: Tests — stack integration
- [x] Update `test/stack.test.ts` to pass new props (`githubOrg`, `githubRepo`)
- [x] Test CfnOutputs exist (role ARN, app name, env name, region)
- [x] Test synthesis throws on missing `githubOrg`
- [x] Test synthesis throws on missing `githubRepo`
- _Requirements: 6.1–6.5, 7.3, 7.4_

## Task 14: Final verification
- [x] Run `npm run build` — no compilation errors
- [x] Run `npm test` — all tests pass
