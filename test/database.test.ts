import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PaHoyNetworkingConstruct } from '../lib/constructs/networking';
import { PaHoyDatabaseConstruct } from '../lib/constructs/database';

describe('PaHoyDatabaseConstruct - development', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    const networking = new PaHoyNetworkingConstruct(stack, 'TestNetworking');
    new PaHoyDatabaseConstruct(stack, 'TestDatabase', {
      vpc: networking.vpc,
      environment: 'development',
    });
    template = Template.fromStack(stack);
  });

  test('creates a PostgreSQL 18.3 instance (Req 2.1)', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      Engine: 'postgres',
      EngineVersion: Match.stringLikeRegexp('18\\.3'),
    });
  });

  test('uses t4g.micro instance type (Req 2.2)', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      DBInstanceClass: 'db.t4g.micro',
    });
  });

  test('allocates 20GB storage (Req 2.3)', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      AllocatedStorage: '20',
    });
  });

  test('uses GP3 storage type (Req 2.4)', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      StorageType: 'gp3',
    });
  });

  test('has MultiAZ disabled (Req 2.5)', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      MultiAZ: false,
    });
  });

  test('is placed in isolated subnet (Req 2.6)', () => {
    template.resourceCountIs('AWS::RDS::DBSubnetGroup', 1);
  });

  test('creates a secret with name PaHoyDbCredentials (Req 2.7)', () => {
    template.hasResourceProperties('AWS::SecretsManager::Secret', {
      Name: 'PaHoyDbCredentials',
    });
  });

  test('has removalPolicy DESTROY in development (Req 5.4)', () => {
    template.hasResource('AWS::RDS::DBInstance', {
      DeletionPolicy: 'Delete',
    });
  });

  test('has backupRetention 0 days in development (Req 5.2)', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      BackupRetentionPeriod: 0,
    });
  });
});

describe('PaHoyDatabaseConstruct - production', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    const networking = new PaHoyNetworkingConstruct(stack, 'TestNetworking');
    new PaHoyDatabaseConstruct(stack, 'TestDatabase', {
      vpc: networking.vpc,
      environment: 'production',
    });
    template = Template.fromStack(stack);
  });

  test('has removalPolicy RETAIN in production (Req 5.4)', () => {
    template.hasResource('AWS::RDS::DBInstance', {
      DeletionPolicy: 'Retain',
    });
  });

  test('has backupRetention 7 days in production (Req 5.6)', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      BackupRetentionPeriod: 7,
    });
  });
});
