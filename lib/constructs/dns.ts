import * as cdk from 'aws-cdk-lib';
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

  /** Registro CNAME creado para api.pahoy.online */
  public readonly cnameRecord: route53.CnameRecord;

  constructor(scope: Construct, id: string, props: PaHoyDnsProps) {
    super(scope, id);

    if (!props.environmentUrl || props.environmentUrl.trim() === '') {
      throw new Error('La URL del environment es requerida');
    }

    this.hostedZone = route53.HostedZone.fromHostedZoneAttributes(this, 'PaHoyHostedZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    this.cnameRecord = new route53.CnameRecord(this, 'ApiCnameRecord', {
      zone: this.hostedZone,
      recordName: 'api',
      domainName: props.environmentUrl,
      ttl: cdk.Duration.seconds(300),
    });
  }
}
