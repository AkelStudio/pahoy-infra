import * as route53 from 'aws-cdk-lib/aws-route53';
import { Construct } from 'constructs';

export interface PaHoyDnsProps {
  /**
   * URL del endpoint del entorno de Elastic Beanstalk.
   * Corresponde a CfnEnvironment.attrEndpointUrl.
   * No puede ser vacía ni compuesta solo de espacios.
   */
  readonly environmentUrl: string;
}

export class PaHoyDnsConstruct extends Construct {
  /** Referencia a la Hosted Zone importada */
  public readonly hostedZone: route53.IHostedZone;

  constructor(scope: Construct, id: string, props: PaHoyDnsProps) {
    super(scope, id);

    if (!props.environmentUrl || props.environmentUrl.trim() === '') {
      throw new Error('La URL del environment es requerida');
    }

    this.hostedZone = route53.HostedZone.fromHostedZoneAttributes(this, 'PaHoyHostedZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    // NOTE: CNAME record for api.pahoy.online removed.
    // API DNS is now handled by A/AAAA alias records in the ApiCloudFront construct,
    // which points to the CloudFront distribution for HTTPS termination.
  }
}
