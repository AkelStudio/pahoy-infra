import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PaHoyNetworkingConstruct } from '../lib/constructs/networking';
import {
  PaHoyEc2DockerConstruct,
  CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST_ID,
} from '../lib/constructs/ec2-docker';

describe('PaHoyEc2DockerConstruct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-1' },
    });
    const networking = new PaHoyNetworkingConstruct(stack, 'TestNetworking');
    const dbSecurityGroup = new ec2.SecurityGroup(stack, 'DbSecurityGroup', {
      vpc: networking.vpc,
    });
    const dbSecret = new secretsmanager.Secret(stack, 'DbSecret');
    const mediaBucket = new s3.Bucket(stack, 'MediaBucket');
    const apiRepository = new ecr.Repository(stack, 'ApiRepo');
    const gatewayRepository = new ecr.Repository(stack, 'GatewayRepo');
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(stack, 'Zone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    new PaHoyEc2DockerConstruct(stack, 'TestEc2', {
      vpc: networking.vpc,
      environment: 'development',
      dbSecurityGroup,
      dbSecret,
      mediaBucket,
      apiRepository,
      gatewayRepository,
      hostedZone,
      dockerCompose: 'services: {}',
      nginxConf: 'events {}',
    });

    template = Template.fromStack(stack);
  });

  test('creates an AL2023 x86_64 t3.micro instance', () => {
    template.hasResourceProperties('AWS::EC2::Instance', {
      InstanceType: 't3.micro',
    });

    const params = (template.toJSON().Parameters ?? {}) as Record<
      string,
      { Type?: string; Default?: string }
    >;
    const al2023 = Object.values(params).find(
      (param) =>
        param.Type === 'AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>' &&
        /al2023-ami.*x86_64/.test(param.Default ?? ''),
    );
    expect(al2023).toBeDefined();
  });

  test('requires IMDSv2 and associates a public IP', () => {
    template.hasResourceProperties('AWS::EC2::LaunchTemplate', {
      LaunchTemplateData: Match.objectLike({
        MetadataOptions: Match.objectLike({ HttpTokens: 'required' }),
      }),
    });
    template.hasResourceProperties('AWS::EC2::Instance', {
      NetworkInterfaces: Match.arrayWith([
        Match.objectLike({ AssociatePublicIpAddress: true }),
      ]),
    });
  });

  test('attaches a stable Elastic IP', () => {
    template.resourceCountIs('AWS::EC2::EIP', 1);
    template.hasResourceProperties('AWS::EC2::EIP', {
      Domain: 'vpc',
    });
  });

  test('allows HTTP only from the CloudFront origin-facing prefix list', () => {
    template.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
      IpProtocol: 'tcp',
      FromPort: 80,
      ToPort: 80,
      SourcePrefixListId: CLOUDFRONT_ORIGIN_FACING_PREFIX_LIST_ID,
    });
  });

  test('allows the instance to reach RDS on 5432', () => {
    template.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
      IpProtocol: 'tcp',
      FromPort: 5432,
      ToPort: 5432,
    });
  });

  test('instance role has SSM core, ECR pull, SSM param and secret access', () => {
    const roles = template.findResources('AWS::IAM::Role');
    expect(JSON.stringify(roles)).toContain('AmazonSSMManagedInstanceCore');

    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Sid: 'EcrPullImages',
            Action: Match.arrayWith(['ecr:BatchGetImage']),
          }),
        ]),
      }),
    });
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Sid: 'BootstrapSecrets',
            Action: Match.arrayWith(['ssm:PutParameter']),
          }),
        ]),
      }),
    });
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Sid: 'ReadDatabaseSecret',
            Action: Match.arrayWith(['secretsmanager:GetSecretValue']),
          }),
        ]),
      }),
    });
  });

  test('creates the origin Route 53 A record for CloudFront', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: 'origin.pahoy.online.',
      Type: 'A',
    });
  });
});
