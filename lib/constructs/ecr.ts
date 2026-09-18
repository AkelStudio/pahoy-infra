import * as cdk from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import { Construct } from 'constructs';

export interface PaHoyEcrProps {
  readonly environment: 'development' | 'production';
  /** Maximum number of images kept per repository (default: 5) */
  readonly maxImageCount?: number;
}

/**
 * PaHoyEcrConstruct — Registries for the backend container images.
 *
 * Creates one repository per service (`pahoy-api`, `pahoy-gateway`) with
 * image scanning on push and a lifecycle rule that keeps only the most recent
 * images so development storage stays bounded. In development the repositories
 * are destroyed with the stack; in production they are retained.
 */
export class PaHoyEcrConstruct extends Construct {
  public readonly apiRepository: ecr.Repository;
  public readonly gatewayRepository: ecr.Repository;

  constructor(scope: Construct, id: string, props: PaHoyEcrProps) {
    super(scope, id);

    const isDevelopment = props.environment === 'development';
    const maxImageCount = props.maxImageCount ?? 5;

    const repositoryConfig = (repositoryName: string): ecr.RepositoryProps => ({
      repositoryName,
      imageScanOnPush: true,
      imageTagMutability: ecr.TagMutability.MUTABLE,
      removalPolicy: isDevelopment
        ? cdk.RemovalPolicy.DESTROY
        : cdk.RemovalPolicy.RETAIN,
      emptyOnDelete: isDevelopment,
      lifecycleRules: [
        {
          description: `Keep only the last ${maxImageCount} images`,
          maxImageCount,
        },
      ],
    });

    this.apiRepository = new ecr.Repository(
      this,
      'ApiRepository',
      repositoryConfig('pahoy-api'),
    );

    this.gatewayRepository = new ecr.Repository(
      this,
      'GatewayRepository',
      repositoryConfig('pahoy-gateway'),
    );

    cdk.Tags.of(this).add('Project', 'PaHoy');
    cdk.Tags.of(this).add('Component', 'ECR');
  }
}
