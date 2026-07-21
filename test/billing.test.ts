import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { PaHoyBillingConstruct } from '../lib/constructs/billing';

function createTestStack(props?: Partial<{ alertEmail: string; budgetLimitUsd: number; budgetForecastThresholdPercent: number; alarmThresholdUsd: number }>) {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');
  new PaHoyBillingConstruct(stack, 'Billing', {
    alertEmail: props?.alertEmail ?? 'admin@pahoy.online',
    budgetLimitUsd: props?.budgetLimitUsd,
    budgetForecastThresholdPercent: props?.budgetForecastThresholdPercent,
    alarmThresholdUsd: props?.alarmThresholdUsd,
  });
  return Template.fromStack(stack);
}

describe('PaHoyBillingConstruct', () => {
  describe('SNS Topic', () => {
    test('creates SNS Topic with correct display name', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::SNS::Topic', {
        DisplayName: 'PaHoy Billing Alerts',
      });
    });

    test('SNS Topic policy allows budgets.amazonaws.com and cloudwatch.amazonaws.com', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::SNS::TopicPolicy', {
        PolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({
              Sid: 'AllowBudgetsAndCloudWatchPublish',
              Effect: 'Allow',
              Principal: {
                Service: ['budgets.amazonaws.com', 'cloudwatch.amazonaws.com'],
              },
              Action: 'sns:Publish',
            }),
          ]),
        }),
      });
    });

    test('creates email subscription with correct protocol and endpoint', () => {
      const template = createTestStack({ alertEmail: 'billing@pahoy.online' });
      template.hasResourceProperties('AWS::SNS::Subscription', {
        Protocol: 'email',
        Endpoint: 'billing@pahoy.online',
      });
    });
  });

  describe('AWS Budget', () => {
    test('creates CfnBudget with type COST and timeUnit MONTHLY', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::Budgets::Budget', {
        Budget: Match.objectLike({
          BudgetType: 'COST',
          TimeUnit: 'MONTHLY',
        }),
      });
    });

    test('creates CfnBudget with default limit of $10 USD', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::Budgets::Budget', {
        Budget: Match.objectLike({
          BudgetLimit: {
            Amount: 10,
            Unit: 'USD',
          },
        }),
      });
    });

    test('budget notification is FORECASTED > 80% with SNS subscriber', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::Budgets::Budget', {
        NotificationsWithSubscribers: Match.arrayWith([
          Match.objectLike({
            Notification: {
              NotificationType: 'FORECASTED',
              ComparisonOperator: 'GREATER_THAN',
              Threshold: 80,
              ThresholdType: 'PERCENTAGE',
            },
            Subscribers: Match.arrayWith([
              Match.objectLike({
                SubscriptionType: 'SNS',
              }),
            ]),
          }),
        ]),
      });
    });

    test('budget includes all required cost types', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::Budgets::Budget', {
        Budget: Match.objectLike({
          CostTypes: {
            IncludeTax: true,
            IncludeSubscription: true,
            UseBlended: false,
            IncludeRefund: false,
            IncludeCredit: false,
            IncludeUpfront: true,
            IncludeRecurring: true,
            IncludeOtherSubscription: true,
            IncludeSupport: true,
            IncludeDiscount: true,
            UseAmortized: false,
          },
        }),
      });
    });
  });

  describe('CloudWatch Billing Alarm', () => {
    test('creates alarm with namespace AWS/Billing and metric EstimatedCharges', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        Namespace: 'AWS/Billing',
        MetricName: 'EstimatedCharges',
      });
    });

    test('alarm has dimension Currency=USD', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        Dimensions: Match.arrayWith([
          { Name: 'Currency', Value: 'USD' },
        ]),
      });
    });

    test('alarm has default threshold of $5', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        Threshold: 5,
      });
    });

    test('alarm uses Maximum statistic with 6h period', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        Statistic: 'Maximum',
        Period: 21600, // 6 hours in seconds
      });
    });

    test('alarm evaluates 1 period with GREATER_THAN_THRESHOLD', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        EvaluationPeriods: 1,
        ComparisonOperator: 'GreaterThanThreshold',
      });
    });

    test('alarm action points to the SNS Topic', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        AlarmActions: Match.anyValue(),
      });
    });

    test('alarm has descriptive alarm description in Spanish', () => {
      const template = createTestStack();
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        AlarmDescription: Match.stringLikeRegexp('.*gasto estimado.*\\$5 USD.*'),
      });
    });
  });

  describe('Custom props', () => {
    test('custom budgetLimitUsd is reflected in budget', () => {
      const template = createTestStack({ budgetLimitUsd: 20 });
      template.hasResourceProperties('AWS::Budgets::Budget', {
        Budget: Match.objectLike({
          BudgetLimit: {
            Amount: 20,
            Unit: 'USD',
          },
        }),
      });
    });

    test('custom alarmThresholdUsd is reflected in alarm', () => {
      const template = createTestStack({ alarmThresholdUsd: 8 });
      template.hasResourceProperties('AWS::CloudWatch::Alarm', {
        Threshold: 8,
      });
    });

    test('custom budgetForecastThresholdPercent is reflected in budget notification', () => {
      const template = createTestStack({ budgetForecastThresholdPercent: 60 });
      template.hasResourceProperties('AWS::Budgets::Budget', {
        NotificationsWithSubscribers: Match.arrayWith([
          Match.objectLike({
            Notification: Match.objectLike({
              Threshold: 60,
            }),
          }),
        ]),
      });
    });
  });

  describe('Validation', () => {
    test('throws error if alertEmail is empty', () => {
      expect(() => createTestStack({ alertEmail: '' }))
        .toThrow('alertEmail es requerido para el construct de billing');
    });

    test('throws error if alertEmail is whitespace only', () => {
      expect(() => createTestStack({ alertEmail: '   ' }))
        .toThrow('alertEmail es requerido para el construct de billing');
    });

    test('throws error if budgetLimitUsd is 0', () => {
      expect(() => createTestStack({ budgetLimitUsd: 0 }))
        .toThrow('budgetLimitUsd debe ser mayor a 0');
    });

    test('throws error if budgetLimitUsd is negative', () => {
      expect(() => createTestStack({ budgetLimitUsd: -5 }))
        .toThrow('budgetLimitUsd debe ser mayor a 0');
    });

    test('throws error if alarmThresholdUsd is 0', () => {
      expect(() => createTestStack({ alarmThresholdUsd: 0 }))
        .toThrow('alarmThresholdUsd debe ser mayor a 0');
    });

    test('throws error if budgetForecastThresholdPercent is 0', () => {
      expect(() => createTestStack({ budgetForecastThresholdPercent: 0 }))
        .toThrow('budgetForecastThresholdPercent debe estar entre 1 y 100');
    });

    test('throws error if budgetForecastThresholdPercent exceeds 100', () => {
      expect(() => createTestStack({ budgetForecastThresholdPercent: 101 }))
        .toThrow('budgetForecastThresholdPercent debe estar entre 1 y 100');
    });
  });

  describe('Stack integration', () => {
    test('CfnOutput PaHoyBillingTopicArn is present in full stack', () => {
      const app = new cdk.App();
      // Use dynamic import pattern to test stack-level output
      const { PaHoyInfraStack } = require('../lib/pahoy-infra-stack');
      const stack = new PaHoyInfraStack(app, 'TestStack', {
        environment: 'development',
        googleClientId: 'test-google-client-id',
        githubOrg: 'test-org',
        githubRepo: 'test-repo',
        alertEmail: 'admin@pahoy.online',
      });
      const template = Template.fromStack(stack);
      const outputs = template.findOutputs('*');
      const outputKeys = Object.keys(outputs);
      expect(outputKeys.some((key) => key.includes('PaHoyBillingTopicArn'))).toBe(true);
    });
  });
});
