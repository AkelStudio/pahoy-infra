import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as cloudfront_origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as route53_targets from 'aws-cdk-lib/aws-route53-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface PaHoySpaHostingProps {
  /** Domain name for the SPA (e.g., 'app.pahoy.online') */
  readonly domainName: string;

  /** Route 53 hosted zone for DNS records */
  readonly hostedZone: route53.IHostedZone;

  /** Deployment environment */
  readonly environment?: 'development' | 'production';

  /** ARN del Web ACL de WAFv2 asociado a la distribución (requerido si CloudFront tiene un pricing plan) */
  readonly webAclId?: string;

  /** Prefijo para el nombre del bucket S3 (default: 'pahoy-spa') */
  readonly bucketPrefix?: string;  // default: 'pahoy-spa'
}

/**
 * PaHoySpaHostingConstruct — S3 + CloudFront hosting for a SPA.
 *
 * Creates:
 * - S3 bucket (private, no public access) for static assets
 * - CloudFront distribution with OAC (Origin Access Control)
 * - ACM certificate for HTTPS on custom domain
 * - Route 53 A/AAAA alias records pointing to CloudFront
 * - SPA routing: 403/404 errors → /index.html (client-side router handles it)
 *
 * Free Tier notes:
 * - S3: 5 GB storage, 20,000 GET, 2,000 PUT free (12 months)
 * - CloudFront: 1 TB transfer out, 10,000,000 requests/mes free (always free)
 * - ACM: certificates are free when used with CloudFront
 * - No GitHub token or deploy keys needed — deploy via `aws s3 sync` from CI/CD
 */
export class PaHoySpaHostingConstruct extends Construct {
  /** S3 bucket holding the SPA static files */
  public readonly bucket: s3.Bucket;

  /** CloudFront distribution serving the SPA */
  public readonly distribution: cloudfront.Distribution;

  /** ACM certificate for the custom domain */
  public readonly certificate: acm.Certificate;

  /** Full domain name for the SPA */
  public readonly fullDomain: string;

  constructor(scope: Construct, id: string, props: PaHoySpaHostingProps) {
    super(scope, id);

    this.fullDomain = props.domainName;

    // --- S3 Bucket ---
    // Private bucket, no public access. CloudFront accesses via OAC.
    const bucketPrefix = props.bucketPrefix ?? 'pahoy-spa';
    this.bucket = new s3.Bucket(this, 'SpaBucket', {
      bucketName: `${bucketPrefix}-${cdk.Stack.of(this).account}-${props.environment ?? 'production'}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: props.environment === 'development'
        ? cdk.RemovalPolicy.DESTROY
        : cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: props.environment === 'development',
    });

    // --- ACM Certificate ---
    // Must be in us-east-1 for CloudFront (this stack is already in us-east-1)
    this.certificate = new acm.Certificate(this, 'SpaCertificate', {
      domainName: props.domainName,
      validation: acm.CertificateValidation.fromDns(props.hostedZone),
    });

    // --- CloudFront Distribution ---
    this.distribution = new cloudfront.Distribution(this, 'SpaDistribution', {
      defaultBehavior: {
        origin: cloudfront_origins.S3BucketOrigin.withOriginAccessControl(this.bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
      },
      defaultRootObject: 'index.html',
      domainNames: [props.domainName],
      certificate: this.certificate,
      webAclId: props.webAclId,
      // SPA routing: return index.html for 403 and 404 (S3 returns 403 for missing keys with OAC)
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.seconds(0),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.seconds(0),
        },
      ],
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
    });

    // --- Route 53 Records ---
    // A record (IPv4)
    new route53.ARecord(this, 'SpaARecord', {
      zone: props.hostedZone,
      recordName: props.domainName,
      target: route53.RecordTarget.fromAlias(
        new route53_targets.CloudFrontTarget(this.distribution),
      ),
    });

    // AAAA record (IPv6)
    new route53.AaaaRecord(this, 'SpaAaaaRecord', {
      zone: props.hostedZone,
      recordName: props.domainName,
      target: route53.RecordTarget.fromAlias(
        new route53_targets.CloudFrontTarget(this.distribution),
      ),
    });

    // --- Tags ---
    cdk.Tags.of(this).add('Project', 'PaHoy');
    cdk.Tags.of(this).add('Component', 'SPA-Hosting');
    cdk.Tags.of(this).add('Environment', props.environment ?? 'production');
  }
}
