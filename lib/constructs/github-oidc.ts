import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface PaHoyGitHubOidcProps {
  readonly githubOrg: string;
  readonly githubRepo: string;
  readonly githubBranchPattern?: string;  // default: 'main'
  readonly ebApplicationName: string;
  readonly ebEnvironmentName: string;
  /** Frontend repo name (e.g. 'pahoy-front') for SPA deploy role */
  readonly githubFrontendRepo?: string;
  /** S3 bucket ARN for SPA static assets (needed for frontend deploy role) */
  readonly spaBucketArn?: string;
  /** CloudFront distribution ARN (needed for frontend cache invalidation) */
  readonly cloudFrontDistributionArn?: string;
}

export class PaHoyGitHubOidcConstruct extends Construct {
  public readonly oidcProvider: iam.OpenIdConnectProvider;
  public readonly deployRole: iam.Role;
  public readonly frontendDeployRole?: iam.Role;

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

    // Backend deploy role with OIDC trust policy
    const branchPattern = props.githubBranchPattern ?? 'main';

    this.deployRole = new iam.Role(this, 'GitHubActionsDeployRole', {
      assumedBy: new iam.OpenIdConnectPrincipal(this.oidcProvider, {
        'StringEquals': {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
        },
        'StringLike': {
          'token.actions.githubusercontent.com:sub': `repo:${props.githubOrg}/${props.githubRepo}:ref:refs/heads/${branchPattern}`,
        },
      }),
      description: 'IAM role for GitHub Actions to deploy backend to Elastic Beanstalk',
    });

    const stack = cdk.Stack.of(this);

    // EB deployment permissions
    this.deployRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        'elasticbeanstalk:CreateApplicationVersion',
        'elasticbeanstalk:UpdateEnvironment',
        'elasticbeanstalk:DescribeEnvironments',
        'elasticbeanstalk:DescribeApplicationVersions',
        'elasticbeanstalk:DescribeEvents',
      ],
      resources: [
        `arn:aws:elasticbeanstalk:${stack.region}:${stack.account}:application/${props.ebApplicationName}`,
        `arn:aws:elasticbeanstalk:${stack.region}:${stack.account}:environment/${props.ebApplicationName}/${props.ebEnvironmentName}`,
        `arn:aws:elasticbeanstalk:${stack.region}:${stack.account}:applicationversion/${props.ebApplicationName}/*`,
      ],
    }));

    // S3 permissions for EB artifact uploads
    this.deployRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        's3:PutObject',
        's3:GetObject',
        's3:GetBucketLocation',
      ],
      resources: [
        `arn:aws:s3:::elasticbeanstalk-${stack.region}-${stack.account}`,
        `arn:aws:s3:::elasticbeanstalk-${stack.region}-${stack.account}/*`,
      ],
    }));

    // Frontend deploy role (pahoy-front → S3 + CloudFront)
    if (props.githubFrontendRepo && props.spaBucketArn) {
      this.frontendDeployRole = new iam.Role(this, 'GitHubActionsFrontendDeployRole', {
        assumedBy: new iam.OpenIdConnectPrincipal(this.oidcProvider, {
          'StringEquals': {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          },
          'StringLike': {
            'token.actions.githubusercontent.com:sub': `repo:${props.githubOrg}/${props.githubFrontendRepo}:*`,
          },
        }),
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
  }
}
