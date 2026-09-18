import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Template, Match } from 'aws-cdk-lib/assertions';
import {
  PaHoyImageStorageConstruct,
  DEFAULT_MEDIA_CORS_ORIGINS,
} from '../lib/constructs/image-storage';

describe('PaHoyImageStorageConstruct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack', {
      env: { account: '123456789012', region: 'us-east-1' },
    });
    const uploaderRole = new iam.Role(stack, 'UploaderRole', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
    });
    new PaHoyImageStorageConstruct(stack, 'TestImageStorage', {
      environment: 'development',
      uploaderRole,
    });
    template = Template.fromStack(stack);
  });

  test('creates a single S3 bucket', () => {
    template.resourceCountIs('AWS::S3::Bucket', 1);
  });

  test('blocks all public access', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
  });

  test('encrypts objects with S3-managed keys', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [
          {
            ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' },
          },
        ],
      },
    });
  });

  test('allows the known browser origins to PUT/GET/HEAD with ETag exposed', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      CorsConfiguration: {
        CorsRules: [
          {
            AllowedOrigins: Match.arrayWith(DEFAULT_MEDIA_CORS_ORIGINS),
            AllowedMethods: Match.arrayWith(['PUT', 'GET', 'HEAD']),
            AllowedHeaders: ['*'],
            ExposedHeaders: ['ETag'],
            MaxAge: 3000,
          },
        ],
      },
    });
  });

  test('grants the uploader role read/write access', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith([Match.stringLikeRegexp('s3:PutObject')]),
            Effect: 'Allow',
          }),
        ]),
      }),
    });
  });
});
