# Implementation Plan

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - WSGIPath Option Setting Exists
  - **CRITICAL**: This test MUST FAIL on unfixed code - failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior - it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: The bug is deterministic - scope to the default case (no `wsgiPath` prop provided)
  - In `test/elastic-beanstalk.test.ts`, add a test that asserts the `CfnEnvironment` contains an option setting with `Namespace: 'aws:elasticbeanstalk:container:python'`, `OptionName: 'WSGIPath'`, `Value: 'pahoy.wsgi:application'`
  - Use `template.hasResourceProperties('AWS::ElasticBeanstalk::Environment', { OptionSettings: Match.arrayWith([Match.objectLike({ Namespace: 'aws:elasticbeanstalk:container:python', OptionName: 'WSGIPath', Value: 'pahoy.wsgi:application' })]) })`
  - Run test on UNFIXED code with `npx jest test/elastic-beanstalk.test.ts`
  - **EXPECTED OUTCOME**: Test FAILS because the option setting does not exist in the current template
  - Document the failure: "Template does not contain option setting for WSGIPath - confirms Gunicorn will use default `application:application`"
  - Mark task complete when test is written, run, and failure is documented
  - _Requirements: 1.1, 2.1_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Existing Option Settings Unchanged
  - **IMPORTANT**: Follow observation-first methodology
  - Observe: The current UNFIXED template contains 8 option settings (VPCId, Subnets, AssociatePublicIpAddress, IamInstanceProfile, SecurityGroups, InstanceType, EnvironmentType, ServiceRole)
  - In `test/elastic-beanstalk.test.ts`, add a test that verifies ALL existing option settings are present using `Match.arrayWith` with each individual setting
  - Verify the test uses `template.hasResourceProperties('AWS::ElasticBeanstalk::Environment', { OptionSettings: Match.arrayWith([...all 8 existing settings...]) })`
  - Run tests on UNFIXED code with `npx jest test/elastic-beanstalk.test.ts`
  - **EXPECTED OUTCOME**: Tests PASS because all existing option settings are present in the current template
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 3. Fix for missing WSGIPath option setting

  - [x] 3.1 Implement the fix
    - In `lib/constructs/elastic-beanstalk.ts`, add `readonly wsgiPath?: string; // default: 'pahoy.wsgi:application'` to the `PaHoyElasticBeanstalkProps` interface
    - In the `CfnEnvironment` `optionSettings` array, add a new entry at the end:
      ```typescript
      {
        namespace: 'aws:elasticbeanstalk:container:python',
        optionName: 'WSGIPath',
        value: props.wsgiPath ?? 'pahoy.wsgi:application',
      },
      ```
    - _Bug_Condition: isBugCondition(template) - template lacks WSGIPath option setting_
    - _Expected_Behavior: template SHALL contain WSGIPath option setting with correct value_
    - _Preservation: All 8 existing option settings remain unchanged_
    - _Requirements: 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4_

  - [x] 3.2 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - WSGIPath Option Setting Exists
    - **IMPORTANT**: Re-run the SAME test from task 1 - do NOT write a new test
    - The test from task 1 encodes the expected behavior (WSGIPath present with correct value)
    - When this test passes, it confirms the expected behavior is satisfied
    - Run `npx jest test/elastic-beanstalk.test.ts`
    - **EXPECTED OUTCOME**: Test PASSES (confirms bug is fixed)
    - _Requirements: 2.1, 2.2_

  - [x] 3.3 Verify preservation tests still pass
    - **Property 2: Preservation** - Existing Option Settings Unchanged
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run preservation property tests from step 2
    - Run `npx jest test/elastic-beanstalk.test.ts`
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Confirm all existing option settings still present after fix (no regressions)

- [x] 4. Checkpoint - Ensure all tests pass
  - Run full test suite with `npm test`
  - Verify type checking passes with `npm run build`
  - Ensure all tests pass, ask the user if questions arise.
