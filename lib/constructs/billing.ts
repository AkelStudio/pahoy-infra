import * as cdk from 'aws-cdk-lib';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cw_actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface PaHoyBillingProps {
  /** Email para recibir alertas de billing */
  readonly alertEmail: string;

  /** Limite mensual del budget en USD (default: 10) */
  readonly budgetLimitUsd?: number;

  /** Porcentaje de forecast para disparar alerta del budget (default: 80) */
  readonly budgetForecastThresholdPercent?: number;

  /** Umbral en USD para la alarma de CloudWatch (default: 5) */
  readonly alarmThresholdUsd?: number;
}

/**
 * PaHoyBillingConstruct — Monitoreo de costos para PaHoy.
 *
 * Crea:
 * - SNS Topic centralizado para alertas de billing
 * - AWS Budget de $10/mes con alerta de forecast al 80%
 * - CloudWatch Billing Alarm con threshold de $5
 *
 * Free Tier notes:
 * - CloudWatch Alarms: usa 1 de 10 gratuitas
 * - AWS Budgets: usa 1 budget. Con el budget manual existente ("My Zero-Spend Budget") = 2 total (limite gratuito: 62 budget-days/mes)
 *   ADVERTENCIA: Si se agrega un 3er budget, se incurrira en $0.02/dia ($0.62/mes) por budget adicional.
 * - SNS Email: incluido en las 1000 notificaciones gratuitas/mes
 */
export class PaHoyBillingConstruct extends Construct {
  /** SNS Topic centralizado para alertas de billing */
  public readonly topic: sns.Topic;

  /** CloudWatch Alarm sobre EstimatedCharges */
  public readonly billingAlarm: cloudwatch.Alarm;

  /** AWS Budget con alerta de forecast */
  public readonly budget: budgets.CfnBudget;

  constructor(scope: Construct, id: string, props: PaHoyBillingProps) {
    super(scope, id);

    // --- Validaciones ---
    if (!props.alertEmail || props.alertEmail.trim() === '') {
      throw new Error('alertEmail es requerido para el construct de billing');
    }

    const budgetLimit = props.budgetLimitUsd ?? 10;
    if (budgetLimit <= 0) {
      throw new Error('budgetLimitUsd debe ser mayor a 0');
    }

    const alarmThreshold = props.alarmThresholdUsd ?? 5;
    if (alarmThreshold <= 0) {
      throw new Error('alarmThresholdUsd debe ser mayor a 0');
    }

    const forecastPercent = props.budgetForecastThresholdPercent ?? 80;
    if (forecastPercent < 1 || forecastPercent > 100) {
      throw new Error('budgetForecastThresholdPercent debe estar entre 1 y 100');
    }

    // --- SNS Topic ---
    // SNS Email tiene 1000 notificaciones gratuitas/mes en el Free Tier
    this.topic = new sns.Topic(this, 'Topic', {
      displayName: 'PaHoy Billing Alerts',
    });

    // Policy para permitir que AWS Budgets y CloudWatch publiquen al topic
    this.topic.addToResourcePolicy(new iam.PolicyStatement({
      sid: 'AllowBudgetsAndCloudWatchPublish',
      effect: iam.Effect.ALLOW,
      principals: [
        new iam.ServicePrincipal('budgets.amazonaws.com'),
        new iam.ServicePrincipal('cloudwatch.amazonaws.com'),
      ],
      actions: ['sns:Publish'],
      resources: [this.topic.topicArn],
    }));

    // Suscripcion email
    this.topic.addSubscription(
      new subscriptions.EmailSubscription(props.alertEmail),
    );

    // --- AWS Budget ---
    // Este es el 2do budget de la cuenta (1 manual "My Zero-Spend Budget" + 1 CDK = 2 total).
    // Limite gratuito: 2 budgets activos (62 budget-days/mes).
    // ADVERTENCIA: Un 3er budget costaria $0.02/dia ($0.62/mes).
    this.budget = new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetName: `PaHoy-Monthly-${budgetLimit}USD`,
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: {
          amount: budgetLimit,
          unit: 'USD',
        },
        costTypes: {
          includeTax: true,
          includeSubscription: true,
          useBlended: false,
          includeRefund: false,
          includeCredit: false,
          includeUpfront: true,
          includeRecurring: true,
          includeOtherSubscription: true,
          includeSupport: true,
          includeDiscount: true,
          useAmortized: false,
        },
      },
      notificationsWithSubscribers: [
        {
          notification: {
            notificationType: 'FORECASTED',
            comparisonOperator: 'GREATER_THAN',
            threshold: forecastPercent,
            thresholdType: 'PERCENTAGE',
          },
          subscribers: [
            {
              subscriptionType: 'SNS',
              address: this.topic.topicArn,
            },
          ],
        },
      ],
    });

    // --- CloudWatch Billing Alarm ---
    // NOTA: Las metricas de AWS/Billing solo existen en us-east-1.
    // Este stack debe desplegarse en us-east-1 para que la alarma funcione correctamente.
    const billingMetric = new cloudwatch.Metric({
      namespace: 'AWS/Billing',
      metricName: 'EstimatedCharges',
      dimensionsMap: {
        Currency: 'USD',
      },
      statistic: 'Maximum',
      period: cdk.Duration.hours(6),
    });

    this.billingAlarm = new cloudwatch.Alarm(this, 'BillingAlarm', {
      metric: billingMetric,
      threshold: alarmThreshold,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      alarmDescription: `Alarma de billing de PaHoy: el gasto estimado acumulado ha superado $${alarmThreshold} USD en el ciclo de facturacion actual.`,
      actionsEnabled: true,
    });

    this.billingAlarm.addAlarmAction(new cw_actions.SnsAction(this.topic));
  }
}
