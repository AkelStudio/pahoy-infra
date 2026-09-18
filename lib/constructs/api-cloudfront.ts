import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as cloudfront_origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as route53_targets from 'aws-cdk-lib/aws-route53-targets';
import { Construct } from 'constructs';

export interface PaHoyApiCloudFrontProps {
  /** Stable HTTP origin hostname (e.g. 'origin.pahoy.online' → EIP). */
  readonly originDomainName: string;

  /** Route 53 hosted zone */
  readonly hostedZone: route53.IHostedZone;

  /** API subdomain (default: 'api.pahoy.online') */
  readonly domainName?: string;
}

/**
 * PaHoyApiCloudFrontConstruct — CloudFront distribution for the API.
 *
 * Provides HTTPS termination for api.pahoy.online via CloudFront,
 * proxying requests to the EC2 Docker host (HTTP origin on :80).
 *
 * This allows the backend to run on HTTP internally while clients
 * always connect over HTTPS with a valid ACM certificate. The default
 * behavior is uncached and forwards all viewer headers so REST and the
 * Socket.IO upgrade both pass through.
 */
export class PaHoyApiCloudFrontConstruct extends Construct {
  public readonly distribution: cloudfront.Distribution;
  public readonly certificate: acm.Certificate;
  public readonly fullDomain: string;

  constructor(scope: Construct, id: string, props: PaHoyApiCloudFrontProps) {
    super(scope, id);

    this.fullDomain = props.domainName ?? 'api.pahoy.online';

    // --- ACM Certificate for api.pahoy.online ---
    this.certificate = new acm.Certificate(this, 'ApiCertificate', {
      domainName: this.fullDomain,
      validation: acm.CertificateValidation.fromDns(props.hostedZone),
    });

    // --- CloudFront Distribution ---
    // Origin: the stable `origin.pahoy.online` EIP over HTTP (nginx :80).
    this.distribution = new cloudfront.Distribution(this, 'ApiDistribution', {
      defaultBehavior: {
        origin: new cloudfront_origins.HttpOrigin(props.originDomainName, {
          protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
        }),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        // API requests: no caching, forward everything
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      },
      domainNames: [this.fullDomain],
      certificate: this.certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
    });

    // --- Route 53: replace CNAME with alias to CloudFront ---
    new route53.ARecord(this, 'ApiARecord', {
      zone: props.hostedZone,
      recordName: 'api',
      target: route53.RecordTarget.fromAlias(
        new route53_targets.CloudFrontTarget(this.distribution),
      ),
    });

    new route53.AaaaRecord(this, 'ApiAaaaRecord', {
      zone: props.hostedZone,
      recordName: 'api',
      target: route53.RecordTarget.fromAlias(
        new route53_targets.CloudFrontTarget(this.distribution),
      ),
    });

    // --- Tags ---
    cdk.Tags.of(this).add('Project', 'PaHoy');
    cdk.Tags.of(this).add('Component', 'API-CloudFront');
  }
}
