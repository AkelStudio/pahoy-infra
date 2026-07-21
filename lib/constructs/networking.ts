import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Construct } from 'constructs';

export interface PaHoyNetworkingProps {
  readonly maxAzs?: number;       // default: 1
  readonly natGateways?: number;  // default: 0
}

export class PaHoyNetworkingConstruct extends Construct {
  public readonly vpc: ec2.Vpc;

  constructor(scope: Construct, id: string, props?: PaHoyNetworkingProps) {
    super(scope, id);

    const maxAzs = props?.maxAzs ?? 1;
    const natGateways = props?.natGateways ?? 0;

    this.vpc = new ec2.Vpc(this, 'PaHoyVpc', {
      maxAzs,
      natGateways,
      subnetConfiguration: [
        {
          cidrMask: 24,
          name: 'PaHoyPublic',
          subnetType: ec2.SubnetType.PUBLIC,
        },
        {
          cidrMask: 24,
          name: 'PaHoyIsolated',
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
        },
      ],
    });
  }
}
