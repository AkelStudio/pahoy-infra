# Documento de Diseno Tecnico — Billing Monitoring

## Overview

Este construct agrega monitoreo de costos al stack de PaHoy mediante tres recursos complementarios que operan dentro del Free Tier de AWS:

1. **SNS Topic** — Canal centralizado para todas las alertas de billing
2. **AWS Budget** — Alerta proactiva cuando el gasto proyectado (forecast) supera el 80% de $10/mes
3. **CloudWatch Billing Alarm** — Alerta reactiva cuando el gasto real acumulado supera $5

Estos recursos complementan el Zero-Spend Budget manual existente ("My Zero-Spend Budget") sin modificarlo ni reemplazarlo.

### Decisiones de Diseno Clave

| Decision | Justificacion |
|----------|---------------|
| SNS Topic separado (no reusar emails directos) | Permite agregar mas suscriptores y otros protocolos (Slack, Lambda) en el futuro sin modificar budgets/alarms |
| CfnBudget (L1) en vez de L2 | No existe construct L2 para AWS Budgets en CDK |
| Alarm en us-east-1 | Metricas de `AWS/Billing` solo existen en us-east-1. El stack actual ya se despliega ahi |
| Budget de forecast (no actual) | Permite actuar ANTES de incurrir en el gasto, no despues |
| Threshold alarm en $5, budget en $10 | Doble capa: la alarm es la primera alerta rapida, el budget cubre el escenario de gasto proyectado mayor |
| Topic policy explicita para budgets y cloudwatch | Sin esta policy, los servicios no pueden publicar al topic |
| 1 budget + 1 manual = 2 total | Exactamente el limite gratuito (62 budget-days/mes) |

### Relacion con el Budget Manual Existente

```
Cuenta 578109960056
├── "My Zero-Spend Budget" (manual, 4 emails)  ← NO SE TOCA
│     └── Alerta: gasto real > $0.01
└── PaHoyBillingConstruct (CDK)                ← NUEVO
      ├── Budget "PaHoy-Monthly": forecast > 80% de $10
      ├── Alarm "EstimatedCharges > $5"
      └── SNS Topic → email configurable
```

---

## Architecture

### Diagrama de Componentes

```mermaid
graph TB
    subgraph PaHoyInfraStack
        subgraph PaHoyBillingConstruct
            Topic[SNS Topic<br/>PaHoy Billing Alerts]
            EmailSub[Email Subscription]
            Budget[CfnBudget<br/>$10/mes, forecast 80%]
            Alarm[CloudWatch Alarm<br/>EstimatedCharges > $5]
        end

        subgraph Existing Constructs
            Net[NetworkingConstruct]
            DB[DatabaseConstruct]
            Auth[AuthConstruct]
            EB[ElasticBeanstalkConstruct]
            GH[GitHubOidcConstruct]
        end
    end

    EmailSub --> Topic
    Budget -->|notifica via| Topic
    Alarm -->|alarm action| Topic
    Topic -->|email| User[Administrador]

    subgraph Existente Manual
        ManualBudget["My Zero-Spend Budget<br/>(no gestionado por CDK)"]
    end

    style ManualBudget fill:#f9f,stroke:#333,stroke-dasharray: 5 5
```

### Flujo de Notificaciones

```mermaid
sequenceDiagram
    participant CW as CloudWatch Metrics
    participant Alarm as Billing Alarm
    participant Budgets as AWS Budgets
    participant SNS as SNS Topic
    participant Email as Administrador

    Note over CW: Metrica EstimatedCharges<br/>se actualiza cada ~6h

    alt Gasto real supera $5
        CW->>Alarm: EstimatedCharges > $5
        Alarm->>SNS: Publish alarm notification
        SNS->>Email: Email de alerta inmediata
    end

    alt Forecast supera 80% de $10
        Budgets->>SNS: Publish budget alert
        SNS->>Email: Email de forecast warning
    end
```

---

## Components and Interfaces

### `PaHoyBillingConstruct`

**Responsabilidad:** Crear y configurar los recursos de monitoreo de costos.

```typescript
// lib/constructs/billing.ts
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

export class PaHoyBillingConstruct extends Construct {
  /** SNS Topic centralizado para alertas de billing */
  public readonly topic: sns.Topic;

  /** CloudWatch Alarm sobre EstimatedCharges */
  public readonly billingAlarm: cloudwatch.Alarm;

  /** AWS Budget con alerta de forecast */
  public readonly budget: budgets.CfnBudget;

  constructor(scope: Construct, id: string, props: PaHoyBillingProps);
}
```

### Recursos Creados

| Recurso | Tipo CDK | Configuracion Clave |
|---------|----------|-------------------|
| SNS Topic | `sns.Topic` | displayName: "PaHoy Billing Alerts", policy para budgets + cloudwatch |
| Email Subscription | `sns.Subscription` | protocol: EMAIL, endpoint: props.alertEmail |
| Budget | `budgets.CfnBudget` | COST, MONTHLY, $10, FORECASTED > 80%, subscriber SNS |
| Billing Alarm | `cloudwatch.Alarm` | AWS/Billing, EstimatedCharges, Currency=USD, Max, 6h, > $5 |

### Integracion con el Stack Principal

```typescript
// lib/pahoy-infra-stack.ts (cambios)
import { PaHoyBillingConstruct } from './constructs/billing';

export interface PaHoyInfraStackProps extends cdk.StackProps {
  // ... props existentes ...
  readonly alertEmail: string;  // NUEVO
}

export class PaHoyInfraStack extends cdk.Stack {
  // ... constructs existentes ...
  public readonly billing: PaHoyBillingConstruct;  // NUEVO

  constructor(scope: Construct, id: string, props: PaHoyInfraStackProps) {
    // ... codigo existente ...

    this.billing = new PaHoyBillingConstruct(this, 'Billing', {
      alertEmail: props.alertEmail,
    });

    // Nuevo CfnOutput
    new cdk.CfnOutput(this, 'PaHoyBillingTopicArn', {
      value: this.billing.topic.topicArn,
    });
  }
}
```

---

## Data Models

### Props de Entrada

```typescript
interface PaHoyBillingProps {
  alertEmail: string;                        // Requerido, validado non-empty
  budgetLimitUsd?: number;                   // Default: 10
  budgetForecastThresholdPercent?: number;    // Default: 80
  alarmThresholdUsd?: number;                // Default: 5
}
```

### CfnBudget Data Structure

```typescript
// Estructura interna del CfnBudget
{
  budget: {
    budgetName: 'PaHoy-Monthly-10USD',
    budgetType: 'COST',
    timeUnit: 'MONTHLY',
    budgetLimit: { amount: 10, unit: 'USD' },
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
  notificationsWithSubscribers: [{
    notification: {
      notificationType: 'FORECASTED',
      comparisonOperator: 'GREATER_THAN',
      threshold: 80,
      thresholdType: 'PERCENTAGE',
    },
    subscribers: [{
      subscriptionType: 'SNS',
      address: '<topic-arn>',
    }],
  }],
}
```

### CfnOutputs Nuevos

| Output Key | Tipo | Ejemplo |
|-----------|------|---------|
| `PaHoyBillingTopicArn` | string | `arn:aws:sns:us-east-1:578109960056:PaHoyBilling-Topic` |

---

## Error Handling

### Errores en Tiempo de Sintesis

| Condicion | Comportamiento |
|-----------|---------------|
| `alertEmail` vacio o no proporcionado | Error: `"alertEmail es requerido para el construct de billing"` |
| `budgetLimitUsd` <= 0 | Error: `"budgetLimitUsd debe ser mayor a 0"` |
| `alarmThresholdUsd` <= 0 | Error: `"alarmThresholdUsd debe ser mayor a 0"` |
| `budgetForecastThresholdPercent` fuera de 1-100 | Error: `"budgetForecastThresholdPercent debe estar entre 1 y 100"` |

### Errores en Tiempo de Despliegue

| Condicion | Comportamiento |
|-----------|---------------|
| Stack desplegado fuera de us-east-1 | La alarm no recibira datos de metrica (no falla, pero no funciona). Se documenta como advertencia. |
| Email subscription pendiente de confirmacion | SNS envia email de confirmacion. Hasta que no se confirme, las alertas no llegan. Comportamiento esperado de AWS. |
| Budget name duplicado | CloudFormation error — el nombre incluye un suffix unico via CDK |

### Estrategia de Validacion

```typescript
constructor(scope: Construct, id: string, props: PaHoyBillingProps) {
  super(scope, id);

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
}
```

---

## SNS Topic Policy

El topic necesita una resource policy que permita a AWS Budgets y CloudWatch publicar mensajes:

```typescript
topic.addToResourcePolicy(new iam.PolicyStatement({
  sid: 'AllowBudgetsAndCloudWatchPublish',
  effect: iam.Effect.ALLOW,
  principals: [
    new iam.ServicePrincipal('budgets.amazonaws.com'),
    new iam.ServicePrincipal('cloudwatch.amazonaws.com'),
  ],
  actions: ['sns:Publish'],
  resources: [topic.topicArn],
}));
```

---

## Free Tier Budget Analysis

| Recurso | Uso en este construct | Limite Free Tier | Estado |
|---------|----------------------|------------------|--------|
| CloudWatch Alarms | 1 | 10 | OK (9 restantes) |
| AWS Budgets | 1 (+ 1 manual = 2 total) | 2 (62 budget-days) | OK (exacto al limite) |
| SNS Email notifications | Variable (pocas/mes) | 1,000/mes | OK |
| SNS Topics | 1 | Sin limite en free tier | OK |
| CloudWatch API requests | Pocas (alarm evaluation) | 1,000,000/mes | OK |

**Advertencia:** Si se agrega un tercer budget (manual o via CDK), se incurrira en un costo de $0.02/dia ($0.62/mes) por cada budget adicional.

---

## Testing Strategy

### Tests Unitarios (`test/billing.test.ts`)

| Test | Validacion |
|------|-----------|
| SNS Topic creation | Topic existe con display name correcto |
| SNS Topic policy | Policy permite budgets.amazonaws.com y cloudwatch.amazonaws.com |
| Email subscription | Subscription con protocol EMAIL y endpoint correcto |
| Budget creation | CfnBudget con type COST, MONTHLY, limit $10 |
| Budget notification | Notification FORECASTED > 80%, subscriber SNS |
| Alarm creation | Alarm con namespace AWS/Billing, metric EstimatedCharges, threshold 5 |
| Alarm action | Alarm action apunta al SNS Topic |
| Alarm dimensions | Dimension Currency=USD |
| Custom props | Valores custom de threshold/limit se reflejan en recursos |
| Validation: empty email | Lanza error con mensaje descriptivo |
| Validation: invalid budget limit | Lanza error con mensaje descriptivo |
| CfnOutput | Output PaHoyBillingTopicArn presente |

### Comandos

```bash
# Tests del construct de billing
npx jest test/billing.test.ts

# Verificar compilacion
npx tsc --noEmit

# Suite completa
npx jest
```
