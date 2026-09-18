import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export interface PaHoyImageStorageProps {
  readonly environment: 'development' | 'production';
  /** IAM role granted read/write/delete on the bucket (EC2 instance role). */
  readonly uploaderRole?: iam.IRole;
  /** Browser/mobile origins allowed to upload and read objects (S3 CORS). */
  readonly corsOrigins?: string[];
}

/** Default origins: the SPA, Capacitor shells and the local Vite dev server. */
export const DEFAULT_MEDIA_CORS_ORIGINS = [
  'https://app.pahoy.online',
  'https://localhost',
  'capacitor://localhost',
  'http://localhost:5173',
];

/**
 * PaHoyImageStorageConstruct — Private S3 bucket for user media.
 *
 * The bucket is fully private (blocked public access, S3-managed encryption);
 * clients upload and download through API-presigned URLs (ADR 0009/0011).
 * CORS is required because browsers PUT the bytes directly to S3.
 */
export class PaHoyImageStorageConstruct extends Construct {
  public readonly bucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: PaHoyImageStorageProps) {
    super(scope, id);

    const isDevelopment = props.environment === 'development';
    const corsOrigins = props.corsOrigins ?? DEFAULT_MEDIA_CORS_ORIGINS;

    this.bucket = new s3.Bucket(this, 'PaHoyImagesBucket', {
      bucketName: isDevelopment ? undefined : 'pahoy-images',
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      cors: [
        {
          allowedOrigins: corsOrigins,
          allowedMethods: [
            s3.HttpMethods.PUT,
            s3.HttpMethods.GET,
            s3.HttpMethods.HEAD,
          ],
          allowedHeaders: ['*'],
          exposedHeaders: ['ETag'],
          maxAge: 3000,
        },
      ],
      removalPolicy: isDevelopment
        ? cdk.RemovalPolicy.DESTROY
        : cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: isDevelopment,
    });

    // The instance role can still read, write and delete objects directly
    // (fallback path for server-side operations).
    if (props.uploaderRole) {
      this.grantAccess(props.uploaderRole);
    }
  }

  /** Grant a role direct read/write/delete access to the media bucket. */
  public grantAccess(role: iam.IRole): void {
    this.bucket.grantReadWrite(role);
    this.bucket.grantDelete(role);
  }
}
