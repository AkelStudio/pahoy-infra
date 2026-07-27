import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as elasticbeanstalk from 'aws-cdk-lib/aws-elasticbeanstalk';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

export interface PaHoyElasticBeanstalkProps {
  readonly vpc: ec2.IVpc;
  readonly dbSecurityGroup: ec2.ISecurityGroup;
  readonly dbSecret: secretsmanager.ISecret;
  readonly applicationName?: string;  // default: 'pahoy-app'
  readonly environmentName?: string;  // default: 'pahoy-env'
  readonly wsgiPath?: string;  // default: 'pahoy.wsgi:application'
}

export class PaHoyElasticBeanstalkConstruct extends Construct {
  public readonly application: elasticbeanstalk.CfnApplication;
  public readonly environment: elasticbeanstalk.CfnEnvironment;
  public readonly instanceSecurityGroup: ec2.SecurityGroup;
  public readonly instanceRole: iam.Role;
  public readonly instanceProfile: iam.CfnInstanceProfile;
  public readonly serviceRole: iam.Role;

  constructor(scope: Construct, id: string, props: PaHoyElasticBeanstalkProps) {
    super(scope, id);

    // Security Group for EB instances
    this.instanceSecurityGroup = new ec2.SecurityGroup(this, 'InstanceSecurityGroup', {
      vpc: props.vpc,
      description: 'Security group for Elastic Beanstalk instances',
      allowAllOutbound: true,
    });

    // Allow EB instances to connect to RDS PostgreSQL
    props.dbSecurityGroup.addIngressRule(
      this.instanceSecurityGroup,
      ec2.Port.tcp(5432),
      'Allow EB instances to connect to RDS PostgreSQL',
    );

    // IAM role for EB EC2 instances
    this.instanceRole = new iam.Role(this, 'InstanceRole', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      description: 'IAM role for Elastic Beanstalk EC2 instances',
    });

    this.instanceRole.addManagedPolicy(
      iam.ManagedPolicy.fromAwsManagedPolicyName('AWSElasticBeanstalkWebTier'),
    );
    this.instanceRole.addManagedPolicy(
      iam.ManagedPolicy.fromAwsManagedPolicyName('AWSElasticBeanstalkWorkerTier'),
    );

    this.instanceRole.addToPolicy(new iam.PolicyStatement({
      actions: ['secretsmanager:GetSecretValue', 'secretsmanager:DescribeSecret'],
      resources: [props.dbSecret.secretArn],
    }));

    this.instanceProfile = new iam.CfnInstanceProfile(this, 'InstanceProfile', {
      roles: [this.instanceRole.roleName],
    });

    // Service role for Elastic Beanstalk
    this.serviceRole = new iam.Role(this, 'ServiceRole', {
      assumedBy: new iam.ServicePrincipal('elasticbeanstalk.amazonaws.com'),
      description: 'Service role for Elastic Beanstalk',
    });

    this.serviceRole.addManagedPolicy(
      iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSElasticBeanstalkEnhancedHealth'),
    );
    this.serviceRole.addManagedPolicy(
      iam.ManagedPolicy.fromAwsManagedPolicyName('AWSElasticBeanstalkManagedUpdatesCustomerRolePolicy'),
    );

    // Elastic Beanstalk Application
    const applicationName = props.applicationName ?? 'pahoy-app';

    this.application = new elasticbeanstalk.CfnApplication(this, 'Application', {
      applicationName,
    });

    // Select public subnets from the VPC
    const publicSubnets = props.vpc.selectSubnets({ subnetType: ec2.SubnetType.PUBLIC });

    // Environment name
    const environmentName = props.environmentName ?? 'pahoy-env';

    // Elastic Beanstalk Environment
    this.environment = new elasticbeanstalk.CfnEnvironment(this, 'Environment', {
      applicationName,
      environmentName,
      solutionStackName: '64bit Amazon Linux 2023 v4.13.4 running Python 3.12',
      optionSettings: [
        {
          namespace: 'aws:ec2:vpc',
          optionName: 'VPCId',
          value: props.vpc.vpcId,
        },
        {
          namespace: 'aws:ec2:vpc',
          optionName: 'Subnets',
          value: publicSubnets.subnetIds.join(','),
        },
        {
          namespace: 'aws:ec2:vpc',
          optionName: 'AssociatePublicIpAddress',
          value: 'true',
        },
        {
          namespace: 'aws:autoscaling:launchconfiguration',
          optionName: 'IamInstanceProfile',
          value: this.instanceProfile.ref,
        },
        {
          namespace: 'aws:autoscaling:launchconfiguration',
          optionName: 'SecurityGroups',
          value: this.instanceSecurityGroup.securityGroupId,
        },
        {
          namespace: 'aws:autoscaling:launchconfiguration',
          optionName: 'InstanceType',
          value: 't4g.micro',
        },
        {
          namespace: 'aws:elasticbeanstalk:environment',
          optionName: 'EnvironmentType',
          value: 'SingleInstance',
        },
        {
          namespace: 'aws:elasticbeanstalk:environment',
          optionName: 'ServiceRole',
          value: this.serviceRole.roleArn,
        },
        {
          namespace: 'aws:elasticbeanstalk:container:python',
          optionName: 'WSGIPath',
          value: props.wsgiPath ?? 'pahoy.wsgi:application',
        },
      ],
    });

    this.environment.addDependency(this.application);
  }
}
