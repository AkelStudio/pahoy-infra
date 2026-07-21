import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoyNetworkingConstruct } from '../lib/constructs/networking';

describe('PaHoyNetworkingConstruct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    new PaHoyNetworkingConstruct(stack, 'TestNetworking');
    template = Template.fromStack(stack);
  });

  test('creates a VPC resource (Req 1.1)', () => {
    template.resourceCountIs('AWS::EC2::VPC', 1);
  });

  test('has 0 NAT Gateways (Req 1.2)', () => {
    template.resourceCountIs('AWS::EC2::NatGateway', 0);
  });

  test('uses exactly 2 AZs — 4 total subnets (2 public + 2 isolated) (Req 1.1)', () => {
    template.resourceCountIs('AWS::EC2::Subnet', 4);
  });

  test('creates a public subnet with MapPublicIpOnLaunch true (Req 1.3)', () => {
    template.hasResourceProperties('AWS::EC2::Subnet', {
      MapPublicIpOnLaunch: true,
    });
  });

  test('creates an isolated subnet with MapPublicIpOnLaunch false (Req 1.4)', () => {
    template.hasResourceProperties('AWS::EC2::Subnet', {
      MapPublicIpOnLaunch: false,
    });
  });
});
