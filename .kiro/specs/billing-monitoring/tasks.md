# Implementation Plan: Billing Monitoring Construct

## Overview

Agregar un construct CDK `PaHoyBillingConstruct` que cree un SNS Topic, un AWS Budget de $10/mes con alerta de forecast al 80%, y una CloudWatch Billing Alarm con threshold de $5. Integrarlo al stack existente sin modificar el Zero-Spend Budget manual de la cuenta. Todo debe mantenerse dentro del Free Tier.

## Tasks

- [x] 1. Crear el construct `PaHoyBillingConstruct`
  - [x] 1.1 Crear archivo `lib/constructs/billing.ts` con la interfaz y clase base
    - Definir `PaHoyBillingProps` con `alertEmail` (requerido), `budgetLimitUsd` (default 10), `budgetForecastThresholdPercent` (default 80), `alarmThresholdUsd` (default 5)
    - Crear la clase `PaHoyBillingConstruct extends Construct` con propiedades publicas `topic`, `billingAlarm`, `budget`
    - Implementar validaciones en el constructor: alertEmail non-empty, budgetLimitUsd > 0, alarmThresholdUsd > 0, forecastPercent entre 1-100
    - _Requirements: 5.1, 5.2, 5.4, 6.1, 6.2, 6.3, 6.4, 6.5_

  - [x] 1.2 Implementar SNS Topic con policy y suscripcion email
    - Crear `sns.Topic` con displayName `PaHoy Billing Alerts`
    - Agregar resource policy que permita `sns:Publish` a `budgets.amazonaws.com` y `cloudwatch.amazonaws.com`
    - Agregar `EmailSubscription` con el email de props
    - Documentar en comentarios que SNS email tiene 1000 notificaciones gratuitas/mes
    - _Requirements: 1.1, 1.2, 1.3, 4.3, 4.4_

  - [x] 1.3 Implementar CfnBudget con notificacion de forecast
    - Crear `budgets.CfnBudget` con budgetType COST, timeUnit MONTHLY, limit desde props (default $10)
    - Configurar costTypes completo (includeTax, includeSubscription, includeUpfront, includeRecurring, includeOtherSubscription, includeSupport, includeDiscount = true; useBlended, useAmortized, includeRefund, includeCredit = false)
    - Configurar notificacion FORECASTED, GREATER_THAN, threshold desde props (default 80%), thresholdType PERCENTAGE
    - Configurar subscriber tipo SNS con el ARN del topic
    - Agregar comentario documentando que este es el 2do budget (1 manual + 1 CDK = 2, limite gratuito)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 4.2, 4.4_

  - [x] 1.4 Implementar CloudWatch Billing Alarm
    - Crear `cloudwatch.Metric` con namespace `AWS/Billing`, metricName `EstimatedCharges`, dimension Currency=USD, statistic Maximum, period 6 horas
    - Crear `cloudwatch.Alarm` con threshold desde props (default $5), evaluationPeriods 1, comparisonOperator GREATER_THAN_THRESHOLD
    - Configurar alarmDescription descriptivo en espanol
    - Agregar alarm action con `cw_actions.SnsAction(topic)`
    - Agregar comentario documentando que metricas de billing solo existen en us-east-1
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.4_

- [x] 2. Integrar con el stack principal
  - [x] 2.1 Modificar `lib/pahoy-infra-stack.ts` para incluir el billing construct
    - Agregar import de `PaHoyBillingConstruct`
    - Agregar `alertEmail: string` a `PaHoyInfraStackProps`
    - Instanciar `PaHoyBillingConstruct` en el constructor del stack
    - Agregar propiedad publica `billing: PaHoyBillingConstruct`
    - Agregar CfnOutput `PaHoyBillingTopicArn` con el ARN del topic
    - _Requirements: 1.4, 5.3, 5.5_

  - [x] 2.2 Actualizar `bin/pahoy-infra.ts` para pasar `alertEmail`
    - Leer `alertEmail` desde CDK context (`-c alertEmail=...`) o variable de entorno `ALERT_EMAIL`
    - Pasar el valor a las props del stack
    - _Requirements: 6.1_

- [x] 3. Checkpoint - Verificar compilacion
  - Ejecutar `npx tsc --noEmit` para verificar que todo compila sin errores de TypeScript
  - _Requirements: 5.5_

- [x] 4. Implementar tests unitarios
  - [x] 4.1 Crear `test/billing.test.ts` con CDK Assertions
    - Test: SNS Topic existe con display name correcto
    - Test: SNS Topic policy permite budgets.amazonaws.com y cloudwatch.amazonaws.com
    - Test: Email subscription con protocol EMAIL y endpoint correcto
    - Test: CfnBudget con type COST, timeUnit MONTHLY, limit $10
    - Test: Budget notification FORECASTED > 80%, subscriber tipo SNS
    - Test: Alarm con namespace AWS/Billing, metric EstimatedCharges, threshold 5
    - Test: Alarm action apunta al SNS Topic
    - Test: Alarm dimension Currency=USD, period 6h, statistic Maximum
    - Test: Valores custom de props se reflejan en recursos (budgetLimit=20, alarmThreshold=8)
    - Test: Validacion lanza error si alertEmail esta vacio
    - Test: Validacion lanza error si budgetLimitUsd <= 0
    - Test: CfnOutput PaHoyBillingTopicArn presente en el stack
    - _Requirements: 5.6, 1.1-1.4, 2.1-2.5, 3.1-3.8, 6.1-6.5_

- [x] 5. Checkpoint final - Ejecutar suite completa de tests
  - Ejecutar `npx jest` para verificar que todos los tests pasan (incluyendo los existentes)
  - Ejecutar `npx tsc --noEmit` como verificacion final de tipos
  - Actualizar README.md con la información de los cambios y documentación relativa
  - Hacer commits atomicos de cada task
  - _Requirements: 5.5, 5.6_

## Notes

- La cuenta ya tiene 1 budget manual ("My Zero-Spend Budget"). Con este construct seran 2 en total, el maximo gratuito.
- El stack se despliega en us-east-1, donde las metricas de billing estan disponibles.
- La suscripcion SNS por email requiere confirmacion manual del destinatario despues del deploy.
- No se modifica ni importa el budget manual existente (Opcion B acordada con el usuario).
- Los imports necesarios son: `aws-cdk-lib/aws-sns`, `aws-cdk-lib/aws-sns-subscriptions`, `aws-cdk-lib/aws-cloudwatch`, `aws-cdk-lib/aws-cloudwatch-actions`, `aws-cdk-lib/aws-budgets`, `aws-cdk-lib/aws-iam`.
- Todos los modulos ya estan disponibles en `aws-cdk-lib` (no se requieren dependencias adicionales).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["2.1", "2.2"] },
    { "id": 3, "tasks": ["3"] },
    { "id": 4, "tasks": ["4.1"] },
    { "id": 5, "tasks": ["5"] }
  ]
}
```
