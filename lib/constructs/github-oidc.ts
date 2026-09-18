import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface PaHoyGitHubOidcProps {
  readonly githubOrg: string;
  readonly githubRepo: string;
  readonly githubBranchPattern?: string;  // default: 'main'
  /**
   * Optional override for the backend role's OIDC `sub` claim (e.g. to allow a
   * fork). When it contains `*`/`?` a `StringLike` condition is used; otherwise
   * `StringEquals`. Frontend/landing roles are always pinned to their repo +
   * branch, accepting both GitHub subject formats.
   */
  readonly githubSubject?: string;
  /** ARNs of the ECR repositories the backend workflow pushes to. */
  readonly ecrRepositoryArns: string[];
  /** ARN of the EC2 instance the backend workflow updates via SSM RunCommand. */
  readonly instanceArn: string;
  /** Frontend repo name (e.g. 'pahoy-front') for SPA deploy role */
  readonly githubFrontendRepo?: string;
  /** S3 bucket ARN for SPA static assets (needed for frontend deploy role) */
  readonly spaBucketArn?: string;
  /** CloudFront distribution ARN (needed for frontend cache invalidation) */
  readonly cloudFrontDistributionArn?: string;
  /** Landing page repo name (e.g. 'pahoy-landing') for landing deploy role */
  readonly githubLandingRepo?: string;
  /** S3 bucket ARN for landing page static assets */
  readonly landingBucketArn?: string;
  /** CloudFront distribution ARN for landing page cache invalidation */
  readonly landingCloudFrontDistributionArn?: string;
}

/**
 * Build the OIDC trust conditions for a GitHub subject. IAM best practice is to
 * pin the `sub` claim to the exact repo + branch (`StringEquals`); a wildcard
 * override falls back to `StringLike`.
 */
function oidcTrustConditions(
  subject: string,
): Record<string, Record<string, string | string[]>> {
  const subKey = 'token.actions.githubusercontent.com:sub';
  if (/[*?]/.test(subject)) {
    return {
      StringEquals: {
        'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
      },
      StringLike: { [subKey]: subject },
    };
  }
  return {
    StringEquals: {
      'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
      [subKey]: subject,
    },
  };
}

/**
 * Trust conditions pinned to a repo + branch. GitHub can issue either the
 * classic `repo:ORG/REPO` subject or the immutable
 * `repo:ORG@OWNER_ID/REPO@REPO_ID` subject (available to organizations that
 * enable immutable subject claims), so both patterns are accepted through an
 * OR'd `StringLike` list. The branch remains exactly pinned.
 */
function oidcRepoTrustConditions(
  org: string,
  repo: string,
  branch: string,
): Record<string, Record<string, string | string[]>> {
  const subKey = 'token.actions.githubusercontent.com:sub';
  return {
    StringEquals: {
      'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
    },
    StringLike: {
      [subKey]: [
        `repo:${org}/${repo}:ref:refs/heads/${branch}`,
        `repo:${org}@*/${repo}@*:ref:refs/heads/${branch}`,
      ],
    },
  };
}

export class PaHoyGitHubOidcConstruct extends Construct {
  public readonly oidcProvider: iam.OpenIdConnectProvider;
  public readonly deployRole: iam.Role;
  public readonly frontendDeployRole?: iam.Role;
  public readonly landingDeployRole?: iam.Role;

  constructor(scope: Construct, id: string, props: PaHoyGitHubOidcProps) {
    super(scope, id);

    this.oidcProvider = new iam.OpenIdConnectProvider(this, 'GitHubOidcProvider', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
      thumbprints: [
        '6938fd4d98bab03faadb97b34396831e3780aea1',
        '1c58a3a8518e8759bf075b76b750d4f2df264fcd',
        '1b511abead59c6ce207077c0bf0e0043b1382612',
      ],
    });

    // Backend deploy role with OIDC trust policy, pinned to the exact
    // repo + branch subject unless an explicit override is provided.
    const branch = props.githubBranchPattern ?? 'main';
    const repoConditions = (
      repo: string,
    ): Record<string, Record<string, string | string[]>> =>
      oidcRepoTrustConditions(props.githubOrg, repo, branch);

    this.deployRole = new iam.Role(this, 'GitHubActionsDeployRole', {
      assumedBy: new iam.OpenIdConnectPrincipal(
        this.oidcProvider,
        props.githubSubject
          ? oidcTrustConditions(props.githubSubject)
          : repoConditions(props.githubRepo),
      ),
      description: 'IAM role for GitHub Actions to deploy backend images to ECR and update the EC2 host',
    });

    const stack = cdk.Stack.of(this);

    // Push backend images to both ECR repositories.
    this.deployRole.addToPolicy(new iam.PolicyStatement({
      actions: ['ecr:GetAuthorizationToken'],
      resources: ['*'],
    }));
    this.deployRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        'ecr:BatchCheckLayerAvailability',
        'ecr:InitiateLayerUpload',
        'ecr:UploadLayerPart',
        'ecr:CompleteLayerUpload',
        'ecr:PutImage',
        'ecr:BatchGetImage',
        'ecr:GetDownloadUrlForLayer',
      ],
      resources: props.ecrRepositoryArns,
    }));

    // Update the running host via SSM RunCommand (docker compose pull && up -d).
    this.deployRole.addToPolicy(new iam.PolicyStatement({
      actions: ['ssm:SendCommand'],
      resources: [
        `arn:${stack.partition}:ssm:${stack.region}::document/AWS-RunShellScript`,
        props.instanceArn,
      ],
    }));
    this.deployRole.addToPolicy(new iam.PolicyStatement({
      actions: ['ssm:GetCommandInvocation'],
      resources: ['*'],
    }));

    // Frontend deploy role (pahoy-front → S3 + CloudFront)
    if (props.githubFrontendRepo && props.spaBucketArn) {
      this.frontendDeployRole = new iam.Role(this, 'GitHubActionsFrontendDeployRole', {
        assumedBy: new iam.OpenIdConnectPrincipal(
          this.oidcProvider,
          repoConditions(props.githubFrontendRepo),
        ),
        description: 'IAM role for GitHub Actions to deploy frontend to S3 + CloudFront',
      });

      // S3 permissions for SPA deploy (aws s3 sync)
      this.frontendDeployRole.addToPolicy(new iam.PolicyStatement({
        actions: [
          's3:PutObject',
          's3:GetObject',
          's3:DeleteObject',
          's3:ListBucket',
          's3:GetBucketLocation',
        ],
        resources: [
          props.spaBucketArn,
          `${props.spaBucketArn}/*`,
        ],
      }));

      // CloudFront invalidation permissions
      if (props.cloudFrontDistributionArn) {
        this.frontendDeployRole.addToPolicy(new iam.PolicyStatement({
          actions: [
            'cloudfront:CreateInvalidation',
            'cloudfront:GetInvalidation',
            'cloudfront:ListInvalidations',
          ],
          resources: [props.cloudFrontDistributionArn],
        }));
      }
    }

    // Landing page deploy role (pahoy-landing → S3 + CloudFront)
    if (props.githubLandingRepo && props.landingBucketArn) {
      this.landingDeployRole = new iam.Role(this, 'GitHubActionsLandingDeployRole', {
        assumedBy: new iam.OpenIdConnectPrincipal(
          this.oidcProvider,
          repoConditions(props.githubLandingRepo),
        ),
        description: 'IAM role for GitHub Actions to deploy landing page to S3 + CloudFront',
      });

      // S3 permissions for landing deploy (aws s3 sync)
      this.landingDeployRole.addToPolicy(new iam.PolicyStatement({
        actions: [
          's3:PutObject',
          's3:GetObject',
          's3:DeleteObject',
          's3:ListBucket',
          's3:GetBucketLocation',
        ],
        resources: [
          props.landingBucketArn,
          `${props.landingBucketArn}/*`,
        ],
      }));

      // CloudFront invalidation permissions
      if (props.landingCloudFrontDistributionArn) {
        this.landingDeployRole.addToPolicy(new iam.PolicyStatement({
          actions: [
            'cloudfront:CreateInvalidation',
            'cloudfront:GetInvalidation',
            'cloudfront:ListInvalidations',
          ],
          resources: [props.landingCloudFrontDistributionArn],
        }));
      }
    }
  }
}
