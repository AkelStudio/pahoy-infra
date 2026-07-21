# Requirements Document

## Introduction

This feature adds AWS Amplify Hosting integration to deploy a Single Page Application (SPA) from a GitHub repository and serve it from the existing Route 53 hosted zone `pahoy.online`. The SPA will be the frontend for the PaHoy application, accessible via the root domain or a subdomain, while the backend API continues to be served from Elastic Beanstalk at `api.pahoy.online`.

## Glossary

- **Amplify_Construct**: CDK construct responsible for creating and configuring the Amplify Hosting app for SPA deployment.
- **SPA_App**: Single Page Application frontend code hosted in a GitHub repository.
- **Hosted_Zone**: The existing Route 53 hosted zone `pahoy.online` with ID `Z028586932K1LAHMW95VE`.
- **Amplify_Domain**: Domain configuration within Amplify for the SPA, either root domain (`pahoy.online`) or subdomain (e.g., `app.pahoy.online`).
- **GitHub_Connection**: OAuth connection between AWS Amplify and the GitHub repository containing SPA source code.
- **Custom_Domain**: Route 53 record(s) pointing to the Amplify Hosting distribution.
- **Stack**: The main CDK stack (`PaHoyInfraStack`) orchestrating all infrastructure constructs.
- **Build_Spec**: Amplify build specification file defining build commands and environment variables.

## Requirements

### Requirement 1: Create Amplify Hosting App for SPA

**User Story:** As a developer, I want to deploy a Single Page Application using AWS Amplify Hosting, so that I can have automatic builds and deployments from a GitHub repository.

#### Acceptance Criteria

1. THE Amplify_Construct SHALL create an Amplify Hosting app with automatic deployment from a specified GitHub repository.
2. THE Amplify_Construct SHALL configure the Amplify app to build and deploy the SPA using appropriate build settings for the frontend framework (React, Vue, Angular, etc.).
3. THE Amplify_Construct SHALL set up environment variables required for the SPA to connect to the backend API at `api.pahoy.online`.
4. WHERE the SPA requires backend API configuration, THE Amplify_Construct SHALL inject the API endpoint URL (`api.pahoy.online`) as an environment variable.
5. THE Amplify_Construct SHALL configure branch protection and deployment rules based on the specified GitHub branch (default: `main`).

### Requirement 2: Configure GitHub Repository Connection

**User Story:** As a developer, I want Amplify to automatically deploy changes when code is pushed to the GitHub repository, so that I have continuous deployment for the SPA.

#### Acceptance Criteria

1. THE Amplify_Construct SHALL create an OAuth connection to the GitHub repository using the GitHub App integration.
2. THE Amplify_Construct SHALL grant Amplify permissions to read the repository and receive webhook events for the specified branch.
3. THE Amplify_Construct SHALL configure automatic builds on code pushes to the connected branch.
4. IF the GitHub repository connection fails, THEN THE Amplify_Construct SHALL provide clear error messages indicating the required GitHub permissions.
5. THE Amplify_Construct SHALL accept GitHub repository details (owner, repository name, branch) as configuration parameters.

### Requirement 3: Integrate with Existing Route 53 Hosted Zone

**User Story:** As a developer, I want the SPA to be served from my custom domain `pahoy.online` (or a subdomain), so that users can access the application with a professional domain name.

#### Acceptance Criteria

1. THE Amplify_Construct SHALL create a custom domain configuration in Amplify pointing to the existing Route 53 hosted zone `pahoy.online`.
2. THE Amplify_Construct SHALL create necessary Route 53 records (A, AAAA, or CNAME) to point the domain or subdomain to the Amplify distribution.
3. THE Amplify_Construct SHALL request and manage SSL/TLS certificates for the custom domain via AWS Certificate Manager (ACM).
4. WHERE a subdomain is used (e.g., `app.pahoy.online`), THE Amplify_Construct SHALL create appropriate DNS records for that subdomain.
5. THE Amplify_Construct SHALL verify domain ownership using the existing Route 53 hosted zone without requiring manual verification steps.

### Requirement 4: Configure SPA Build Settings

**User Story:** As a developer, I want to customize the build process for my SPA, so that it compiles correctly with all necessary dependencies and environment variables.

#### Acceptance Criteria

1. THE Amplify_Construct SHALL provide a default build specification (`buildspec.yml` or Amplify YAML configuration) appropriate for common SPA frameworks.
2. WHERE custom build commands are required, THE Amplify_Construct SHALL allow overriding the default build specification.
3. THE Amplify_Construct SHALL configure the build to inject environment variables including API endpoint, authentication configuration, and any other SPA-specific settings.
4. THE Amplify_Construct SHALL set up appropriate build caching to improve deployment speed.
5. IF the build fails, THEN THE Amplify_Construct SHALL configure Amplify to send notifications and prevent deployment of broken builds.

### Requirement 5: Integrate Amplify Construct into Main Stack

**User Story:** As an infrastructure developer, I want the Amplify construct to integrate seamlessly with the existing CDK stack, so that the SPA deployment is part of the infrastructure-as-code.

#### Acceptance Criteria

1. THE Stack SHALL instantiate the Amplify_Construct after the DNS construct and before output generation, storing it in a property `public readonly amplify` of type `PaHoyAmplifyConstruct`.
2. THE Stack SHALL pass required configuration parameters to the Amplify_Construct including GitHub repository details, domain configuration, and environment variables.
3. THE Stack SHALL export the SPA URL (e.g., `https://pahoy.online` or `https://app.pahoy.online`) as a CfnOutput with logical ID `PaHoySpaUrl`.
4. THE Stack SHALL export the Amplify App ID as a CfnOutput with logical ID `PaHoyAmplifyAppId` for reference in other systems.
5. THE Amplify_Construct SHALL be named `PaHoyAmplifyConstruct` as an exported class and instantiated with construct ID `'Amplify'`, consistent with the pattern of other constructs in the project.

### Requirement 6: Implement Amplify Construct Structure

**User Story:** As an infrastructure developer, I want the Amplify construct to follow existing project conventions, so that it's maintainable and consistent with other infrastructure components.

#### Acceptance Criteria

1. THE Amplify_Construct SHALL reside in the file `lib/constructs/amplify.ts` following the project's directory structure.
2. THE Amplify_Construct SHALL export a class named `PaHoyAmplifyConstruct` that extends `Construct` (from `constructs`) and an interface `PaHoyAmplifyProps` defining its input properties.
3. THE Amplify_Construct SHALL define in `PaHoyAmplifyProps` the required properties: `githubOwner` (string), `githubRepo` (string), `domainName` (string, default: `'pahoy.online'`), and `branch` (string, default: `'main'`).
4. THE Amplify_Construct SHALL define in `PaHoyAmplifyProps` optional properties: `environmentVariables` (Record<string, string>), `buildSpec` (any), and `subdomain` (string, optional).
5. THE Amplify_Construct SHALL implement a constructor with signature `(scope: Construct, id: string, props: PaHoyAmplifyProps)`.
6. THE Amplify_Construct SHALL use the modules `aws-cdk-lib/aws-amplify`, `aws-cdk-lib/aws-route53`, and `aws-cdk-lib/aws-certificatemanager` for configuration.
7. THE Amplify_Construct SHALL expose as `public readonly` properties the created Amplify app and custom domain for reference by other constructs.

### Requirement 7: Configure Environment Variables for SPA

**User Story:** As a developer, I want the SPA to have access to necessary configuration values at build time and runtime, so that it can properly connect to backend services.

#### Acceptance Criteria

1. THE Amplify_Construct SHALL automatically inject the backend API URL (`api.pahoy.online`) as an environment variable named `REACT_APP_API_URL` (or framework-appropriate equivalent).
2. THE Amplify_Construct SHALL inject the AWS region as an environment variable for any AWS SDK usage in the SPA.
3. THE Amplify_Construct SHALL allow custom environment variables to be passed through the construct properties.
4. WHERE Cognito authentication is required, THE Amplify_Construct SHALL inject the Cognito User Pool ID and Client ID as environment variables.
5. THE Amplify_Construct SHALL ensure environment variables are available both during the build process and at runtime in the deployed SPA.

### Requirement 8: Set Up Monitoring and Alerts

**User Story:** As an operations engineer, I want to monitor the SPA deployment and receive alerts for build failures or service issues, so that I can quickly respond to problems.

#### Acceptance Criteria

1. THE Amplify_Construct SHALL configure build notifications to send alerts when builds fail.
2. WHERE CloudWatch integration is available, THE Amplify_Construct SHALL set up basic monitoring for the Amplify app.
3. THE Amplify_Construct SHALL configure appropriate IAM permissions for the Amplify service role to access required AWS resources.
4. IF the domain verification or SSL certificate provisioning fails, THEN THE Amplify_Construct SHALL provide clear error messages in the CDK synthesis output.
5. THE Amplify_Construct SHALL follow the project's existing patterns for resource naming and tagging for consistency with other infrastructure components.

### Requirement 9: Handle Multiple Deployment Environments

**User Story:** As a developer, I want to deploy the SPA to different environments (development, production), so that I can test changes before promoting to production.

#### Acceptance Criteria

1. WHERE the Stack is configured for `environment: 'development'`, THE Amplify_Construct SHALL use development-specific settings such as a `develop` branch or `dev.` subdomain prefix.
2. WHERE the Stack is configured for `environment: 'production'`, THE Amplify_Construct SHALL use production-specific settings with the `main` branch and primary domain.
3. THE Amplify_Construct SHALL allow environment-specific overrides for build specifications and environment variables.
4. WHERE multiple environments are deployed, THE Amplify_Construct SHALL ensure domain names are unique and don't conflict (e.g., `dev.pahoy.online` for development, `pahoy.online` for production).
5. THE Amplify_Construct SHALL follow the same environment configuration pattern used by other constructs in the project (via Stack props).

### Requirement 10: Configure Redirects and Rewrites for SPA Routing

**User Story:** As a frontend developer, I want the SPA to properly handle client-side routing, so that users can bookmark and share URLs without getting 404 errors.

#### Acceptance Criteria

1. THE Amplify_Construct SHALL configure Amplify redirects and rewrite rules to support Single Page Application routing (all non-file requests redirect to index.html).
2. WHERE the SPA uses hash-based routing, THE Amplify_Construct SHALL configure appropriate URL handling.
3. THE Amplify_Construct SHALL set up custom error pages (404, 403) that redirect to the SPA for client-side handling.
4. THE Amplify_Construct SHALL configure cache headers appropriately for SPA static assets.
5. THE Amplify_Construct SHALL document the required `amplify.yml` or `rewrites` configuration for common SPA frameworks in the construct documentation.
