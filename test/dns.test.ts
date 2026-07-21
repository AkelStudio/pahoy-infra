import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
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

  test('crea un RecordSet de tipo CNAME (Req 2.1)', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Type: 'CNAME',
    });
  });

  test('el RecordSet tiene Name que comienza con api. (Req 2.1)', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: Match.stringLikeRegexp('^api\\..*'),
    });
  });

  test('el RecordSet referencia la Hosted Zone ID correcta Z028586932K1LAHMW95VE (Req 1.3)', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      HostedZoneId: 'Z028586932K1LAHMW95VE',
    });
  });

  test('el RecordSet tiene TTL de 300 (Req 2.3)', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      TTL: '300',
    });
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

  test('las propiedades hostedZone y cnameRecord son accesibles en la instancia (Req 1.3, 4.6)', () => {
    expect(construct.hostedZone).toBeDefined();
    expect(construct.cnameRecord).toBeDefined();
  });
});
