import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoyDnsConstruct } from '../lib/constructs/dns';

describe('PaHoyDnsConstruct', () => {
  let template: Template;
  let construct: PaHoyDnsConstruct;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    construct = new PaHoyDnsConstruct(stack, 'Dns', {
      environmentUrl: 'pahoy-env.us-east-1.elasticbeanstalk.com',
    });
    template = Template.fromStack(stack);
  });

  test('no crea una nueva Hosted Zone — valida importación, no creación (Req 1.1, 1.2)', () => {
    template.resourceCountIs('AWS::Route53::HostedZone', 0);
  });

  test('no crea registros DNS directos — API DNS es manejado por ApiCloudFront construct', () => {
    template.resourceCountIs('AWS::Route53::RecordSet', 0);
  });

  test('lanza error si environmentUrl es cadena vacía (Req 2.5, 4.7)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ErrorStack');
    expect(() => {
      new PaHoyDnsConstruct(stack, 'Dns', { environmentUrl: '' });
    }).toThrow('La URL del environment es requerida');
  });

  test('lanza error si environmentUrl es solo espacios (Req 2.5, 4.7)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ErrorStack2');
    expect(() => {
      new PaHoyDnsConstruct(stack, 'Dns', { environmentUrl: '   ' });
    }).toThrow('La URL del environment es requerida');
  });

  test('la propiedad hostedZone es accesible en la instancia (Req 1.3, 4.6)', () => {
    expect(construct.hostedZone).toBeDefined();
  });
});
