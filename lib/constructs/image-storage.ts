import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export interface PaHoyImageStorageProps {
  readonly environment: 'development' | 'production';
  readonly uploaderRole: iam.IRole;
}

export class PaHoyImageStorageConstruct extends Construct {
  public readonly bucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: PaHoyImageStorageProps) {
    super(scope, id);

    const isDevelopment = props.environment === 'development';

    this.bucket = new s3.Bucket(this, 'PaHoyImagesBucket', {
      bucketName: isDevelopment ? undefined : 'pahoy-images',
      // Lectura publica para acceso por URL directa
      blockPublicAccess: new s3.BlockPublicAccess({
        blockPublicAcls: false,
        ignorePublicAcls: false,
        blockPublicPolicy: false,
        restrictPublicBuckets: false,
      }),
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_PREFERRED,
      publicReadAccess: true,
      removalPolicy: isDevelopment ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: isDevelopment,
    });

    // El backend (EB) puede leer, escribir y eliminar objetos del bucket
    // Read necesario para collectstatic (HeadObject verifica existencia)
    this.bucket.grantReadWrite(props.uploaderRole);
    this.bucket.grantDelete(props.uploaderRole);
  }
}
