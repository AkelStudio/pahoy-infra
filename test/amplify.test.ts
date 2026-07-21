import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { PaHoyAmplifyConstruct } from '../lib/constructs/amplify';

describe('PaHoyAmplifyConstruct', () => {
  let template: Template;
  let construct: PaHoyAmplifyConstruct;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'TestZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    construct = new PaHoyAmplifyConstruct(stack, 'Amplify', {
      githubOwner: 'test-owner',
      githubRepo: 'test-repo',
      hostedZone,
    });
    template = Template.fromStack(stack);
  });

  test('crea un recurso AWS::Amplify::App (Req 6.6)', () => {
    template.resourceCountIs('AWS::Amplify::App', 1);
  });

  test('el recurso Amplify App tiene las propiedades correctas (Req 6.6)', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      Name: Match.stringLikeRegexp('pahoy-spa-.*'),
    });
  });

  test('crea un rol IAM para el servicio Amplify (Req 6.6)', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'sts:AssumeRole',
            Effect: 'Allow',
            Principal: Match.objectLike({
              Service: 'amplify.amazonaws.com',
            }),
          }),
        ]),
      }),
    });
  });

  test('crea un recurso AWS::Amplify::Branch (Req 6.6)', () => {
    template.resourceCountIs('AWS::Amplify::Branch', 1);
  });

  test('lanza error si githubOwner es cadena vacía (Req 6.7)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ErrorStack1');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'Zone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    expect(() => {
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: '',
        githubRepo: 'test-repo',
        hostedZone,
      });
    }).toThrow('githubOwner is required');
  });

  test('lanza error si githubRepo es cadena vacía (Req 6.7)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ErrorStack2');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'Zone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    expect(() => {
      new PaHoyAmplifyConstruct(stack, 'Amplify', {
        githubOwner: 'test-owner',
        githubRepo: '',
        hostedZone,
      });
    }).toThrow('githubRepo is required');
  });

  test('las propiedades app, branch y fullDomain son accesibles en la instancia (Req 6.7)', () => {
    expect(construct.app).toBeDefined();
    expect(construct.branch).toBeDefined();
    expect(construct.fullDomain).toBeDefined();
    expect(typeof construct.fullDomain).toBe('string');
  });
});
