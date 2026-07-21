# Implementation Plan: Amplify SPA Route53 Integration

## Overview

This implementation plan breaks down the Amplify SPA Route53 integration feature into discrete coding tasks. The feature adds AWS Amplify Hosting to deploy a Single Page Application from a GitHub repository and serve it from the existing Route 53 hosted zone `pahoy.online`. The SPA will be accessible via either the root domain (`pahoy.online`) or a subdomain, while the backend API continues to be served from Elastic Beanstalk at `api.pahoy.online`.

## Tasks

- [x] 1. Create Amplify construct infrastructure
  - [x] 1.1 Create basic Amplify construct file with interface and structure
    - Create file `lib/constructs/amplify.ts`
    - Define `PaHoyAmplifyProps` interface with required properties
    - Define `PaHoyAmplifyConstruct` class extending `Construct`
    - Add basic constructor with validation logic
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

  - [x] 1.2 Write snapshot tests for basic construct structure
    - Test that construct creates expected CDK resources
    - Verify IAM role creation for Amplify service
    - Validate required properties and error handling
    - _Requirements: 6.6, 6.7_

- [x] 2. Implement GitHub repository integration
  - [x] 2.1 Configure Amplify GitHub source code provider
    - Implement GitHub OAuth token retrieval from Secrets Manager
    - Set up repository connection with proper permissions
    - Configure automatic builds on code pushes
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 2.2 Add environment-specific branch configuration
    - Implement development/production branch selection
    - Configure branch protection and deployment rules
    - Set up auto-branch deletion for development environment
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

  - [x] 2.3 Write unit tests for GitHub integration
    - Test GitHub repository connection configuration
    - Verify branch configuration based on environment
    - Test error handling for missing repository parameters
    - _Requirements: 2.4, 2.5_

- [ ] 3. Checkpoint - Basic construct validation
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Implement Route 53 domain integration
  - [ ] 4.1 Configure custom domain with existing hosted zone
    - Import existing Route 53 hosted zone reference
    - Set up custom domain configuration in Amplify
    - Configure SSL/TLS certificate provisioning via ACM
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

  - [ ] 4.2 Implement domain/subdomain selection logic
    - Support both root domain and subdomain configurations
    - Create appropriate Route 53 record types (A, AAAA, CNAME)
    - Implement domain name construction logic
    - _Requirements: 3.4, 3.5, 9.4_

  - [ ]* 4.3 Write integration tests for domain configuration
    - Test domain verification flow
    - Verify Route 53 record creation
    - Test SSL certificate provisioning
    - _Requirements: 3.3, 3.5_

- [ ] 5. Configure SPA build settings and environment variables
  - [ ] 5.1 Implement default build specification
    - Create default `buildSpec` for common SPA frameworks
    - Support React, Vue, Angular build configurations
    - Configure build caching for performance
    - _Requirements: 4.1, 4.2, 4.4_

  - [ ] 5.2 Implement environment variable injection
    - Automatically inject backend API URL (`api.pahoy.online`)
    - Add AWS region for SDK usage
    - Support custom environment variables from props
    - _Requirements: 1.3, 1.4, 7.1, 7.2, 7.3, 7.4, 7.5_

  - [ ] 5.3 Configure SPA routing and redirect rules
    - Set up rewrite rules for client-side routing
    - Configure custom error pages (404, 403)
    - Set appropriate cache headers for static assets
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

  - [ ]* 5.4 Write tests for build configuration
    - Test environment variable injection
    - Verify build specification structure
    - Test SPA routing configuration
    - _Requirements: 4.3, 4.5_

- [ ] 6. Checkpoint - Domain and build configuration
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Integrate Amplify construct into main stack
  - [ ] 7.1 Update main stack to instantiate Amplify construct
    - Add `amplify` property to `PaHoyInfraStack` class
    - Instantiate construct after DNS and before GitHub OIDC
    - Pass required configuration from stack props
    - _Requirements: 5.1, 5.2, 5.5_

  - [ ] 7.2 Add CloudFormation outputs for SPA configuration
    - Export SPA URL as `PaHoySpaUrl` output
    - Export Amplify App ID as `PaHoyAmplifyAppId` output
    - Add domain status output for monitoring
    - _Requirements: 5.3, 5.4_

  - [ ] 7.3 Implement monitoring and alerting configuration
    - Configure build failure notifications
    - Set up basic CloudWatch monitoring
    - Implement IAM permissions following least privilege
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_

  - [ ]* 7.4 Write integration tests for stack integration
    - Test construct instantiation in main stack
    - Verify CloudFormation outputs
    - Test environment-specific configuration
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [ ] 8. Implement compliance and security features
  - [ ] 8.1 Configure IAM permissions with least privilege
    - Set up Amplify service role with minimal permissions
    - Configure GitHub app permissions (read-only access)
    - Implement proper resource tagging
    - _Requirements: 8.3, 8.5_

  - [ ] 8.2 Add security validation and error handling
    - Implement input validation for all required properties
    - Add error handling for domain verification failures
    - Configure SSL/TLS enforcement (TLS 1.2+)
    - _Requirements: 1.5, 3.5, 4.5_

  - [ ]* 8.3 Write compliance tests
    - Test IAM least privilege configuration
    - Verify secure resource configuration
    - Check for security best practices
    - _Requirements: 8.4, 8.5_

- [ ] 9. Final checkpoint - Complete implementation
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Documentation and cleanup
  - [ ] 10.1 Add comprehensive code comments
    - Document all public interfaces and methods
    - Add usage examples in comments
    - Document environment variable requirements
    - _Requirements: 6.7_

  - [ ] 10.2 Update project documentation
    - Update README with Amplify integration details
    - Add deployment instructions for SPA
    - Document domain configuration options
    - _Requirements: 10.5_

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- The design document notes that property-based testing (PBT) is NOT appropriate for IaC features; use snapshot, integration, and unit tests instead
- All constructs must follow existing project patterns in `lib/constructs/`
- Integration with existing infrastructure (Route 53, Secrets Manager) must maintain backward compatibility
- Environment-specific configuration follows the same pattern as other constructs
- Security considerations: IAM least privilege, SSL/TLS enforcement, proper secret management

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "4.1"] },
    { "id": 2, "tasks": ["2.3", "4.2", "5.1"] },
    { "id": 3, "tasks": ["4.3", "5.2", "5.3"] },
    { "id": 4, "tasks": ["5.4", "7.1", "8.1"] },
    { "id": 5, "tasks": ["7.2", "7.3", "8.2"] },
    { "id": 6, "tasks": ["7.4", "8.3", "10.1"] },
    { "id": 7, "tasks": ["10.2"] }
  ]
}
```
