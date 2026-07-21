import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface PaHoyGitHubOidcProps {
  readonly githubOrg: string;
  readonly githubRepo: string;
  readonly githubBranchPattern?: string;  // default: 'main'
  readonly ebApplicationName: string;
  readonly ebEnvironmentName: string;
}

export class PaHoyGitHubOidcConstruct extends Construct {
  public readonly oidcProvider: iam.OpenIdConnectProvider;
  public readonly deployRole: iam.Role;

  constructor(scope: Construct, id: string, props: PaHoyGitHubOidcProps) {
    super(scope, id);

    this.oidcProvider = new iam.OpenIdConnectProvider(this, 'GitHubOidcProvider', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
      thumbprints: ['6938fd4d98bab03faadb97b34396831e3780aea1'],
    });

    // Deploy role with OIDC trust policy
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
      description: 'IAM role for GitHub Actions to deploy to Elastic Beanstalk',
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
  }
}
