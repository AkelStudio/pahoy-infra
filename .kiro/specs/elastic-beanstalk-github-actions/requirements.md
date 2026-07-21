# Requirements Document

## Introduction

This feature adds Elastic Beanstalk infrastructure and GitHub Actions OIDC-based deployment support to the PaHoy CDK project. The goal is to provision the AWS resources necessary for a separate GitHub repository to deploy a Python/Django application to Elastic Beanstalk without static credentials, while allowing the EB instances to access the existing RDS PostgreSQL database.

## Glossary

- **CDK_Stack**: The PaHoyInfraStack AWS CDK stack that provisions all infrastructure resources
- **EB_Application**: An AWS Elastic Beanstalk application resource that logically groups environments
- **EB_Environment**: An AWS Elastic Beanstalk environment running application instances within the VPC
- **OIDC_Provider**: An AWS IAM OpenID Connect identity provider that trusts GitHub Actions tokens
- **GitHub_Actions_Role**: An IAM role assumable by GitHub Actions via OIDC federation for deployment
- **EB_Instance_Profile**: An IAM instance profile attached to EC2 instances running in the EB environment
- **EB_Service_Role**: An IAM service role used by the Elastic Beanstalk service to manage resources
- **Security_Group**: A VPC security group controlling network access between EB instances and RDS
- **VPC**: The existing Virtual Private Cloud with public and isolated subnets
- **RDS_Instance**: The existing PostgreSQL database instance in the isolated subnet
- **DB_Secret**: The existing Secrets Manager secret containing database credentials

## Requirements

### Requirement 1: Elastic Beanstalk Application and Environment

**User Story:** As a developer, I want an Elastic Beanstalk application and environment provisioned in the existing VPC, so that I have a managed platform to run my Django application with access to the database.

#### Acceptance Criteria

1. THE CDK_Stack SHALL provision an EB_Application with a defined application name
2. THE CDK_Stack SHALL provision an EB_Environment associated with the EB_Application
3. THE EB_Environment SHALL be configured to run in the public subnets of the existing VPC
4. THE EB_Environment SHALL use a single-instance environment type for development
5. THE EB_Environment SHALL use the 64bit Amazon Linux 2023 platform with Python 3 runtime (Django/WSGI)
6. WHEN the EB_Environment is created, THE CDK_Stack SHALL assign the EB_Instance_Profile to its instances
7. WHEN the EB_Environment is created, THE CDK_Stack SHALL assign the EB_Service_Role as the service role

### Requirement 2: Network Security for Database Access

**User Story:** As a developer, I want EB instances to securely connect to the RDS database, so that my application can access the database without exposing it publicly.

#### Acceptance Criteria

1. THE CDK_Stack SHALL create a Security_Group for EB instances within the VPC
2. THE CDK_Stack SHALL add an ingress rule on the RDS_Instance security group allowing TCP traffic on port 5432 from the EB Security_Group
3. WHEN the EB_Environment is created, THE CDK_Stack SHALL attach the EB Security_Group to EB instances
4. THE RDS_Instance SHALL remain in the isolated subnet without public accessibility

### Requirement 3: GitHub Actions OIDC Provider

**User Story:** As a DevOps engineer, I want an IAM OIDC provider for GitHub Actions, so that GitHub workflows can authenticate with AWS without static credentials.

#### Acceptance Criteria

1. THE CDK_Stack SHALL create an OIDC_Provider that trusts the GitHub Actions token issuer (token.actions.githubusercontent.com)
2. THE OIDC_Provider SHALL restrict the audience to "sts.amazonaws.com"
3. THE OIDC_Provider SHALL use the GitHub Actions OIDC thumbprint for TLS verification

### Requirement 4: GitHub Actions IAM Role

**User Story:** As a DevOps engineer, I want an IAM role that GitHub Actions can assume, so that deployment workflows can interact with Elastic Beanstalk securely.

#### Acceptance Criteria

1. THE CDK_Stack SHALL create a GitHub_Actions_Role with a trust policy allowing the OIDC_Provider as a federated principal
2. THE GitHub_Actions_Role trust policy SHALL restrict the "sub" claim to a configurable GitHub repository and branch pattern
3. THE GitHub_Actions_Role SHALL have permissions to create EB application versions
4. THE GitHub_Actions_Role SHALL have permissions to update EB environments
5. THE GitHub_Actions_Role SHALL have permissions to upload deployment artifacts to the EB S3 bucket
6. THE GitHub_Actions_Role SHALL have permissions to describe EB environments and application versions

### Requirement 5: Elastic Beanstalk Instance Profile and Service Role

**User Story:** As a developer, I want proper IAM roles for EB instances and the EB service, so that instances can read database secrets and the service can manage resources.

#### Acceptance Criteria

1. THE CDK_Stack SHALL create an EB_Instance_Profile with an associated IAM role
2. THE EB_Instance_Profile role SHALL have permissions to read the DB_Secret from Secrets Manager
3. THE EB_Instance_Profile role SHALL include the AWSElasticBeanstalkWebTier managed policy
4. THE EB_Instance_Profile role SHALL include the AWSElasticBeanstalkWorkerTier managed policy
5. THE CDK_Stack SHALL create an EB_Service_Role with the AWSElasticBeanstalkEnhancedHealth managed policy
6. THE EB_Service_Role SHALL include the AWSElasticBeanstalkManagedUpdatesCustomerRolePolicy managed policy

### Requirement 6: Stack Outputs for Deployment Configuration

**User Story:** As a DevOps engineer, I want CloudFormation outputs with deployment-relevant values, so that the GitHub Actions workflow in the separate repository can reference them.

#### Acceptance Criteria

1. THE CDK_Stack SHALL output the GitHub_Actions_Role ARN
2. THE CDK_Stack SHALL output the EB_Application name
3. THE CDK_Stack SHALL output the EB_Environment name
4. THE CDK_Stack SHALL output the AWS region
5. WHEN all resources are provisioned, THE CDK_Stack SHALL export the outputs with descriptive names

### Requirement 7: Configurable GitHub Repository Constraint

**User Story:** As a DevOps engineer, I want to configure which GitHub repository and branch can deploy, so that only authorized workflows can trigger deployments.

#### Acceptance Criteria

1. THE CDK_Stack SHALL accept a configurable parameter for the GitHub organization and repository name
2. THE CDK_Stack SHALL accept a configurable parameter for the allowed branch pattern
3. IF the GitHub repository parameter is not provided, THEN THE CDK_Stack SHALL fail synthesis with a descriptive error message
4. THE GitHub_Actions_Role trust policy SHALL use the configured repository and branch values in the "sub" claim condition
