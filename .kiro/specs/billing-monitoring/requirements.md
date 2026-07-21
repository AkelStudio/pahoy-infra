# Documento de Requisitos — Billing Monitoring

## Introduccion

La cuenta AWS de PaHoy (578109960056) actualmente tiene un Zero-Spend Budget creado manualmente ("My Zero-Spend Budget") con 4 suscriptores de email. Sin embargo, no cuenta con alarmas de CloudWatch ni topics SNS para centralizar notificaciones de costos, ni un budget de threshold para alertas de forecast.

El objetivo es agregar un construct CDK que complemente la configuracion existente con:
1. Un SNS Topic centralizado para alertas de billing
2. Un AWS Budget de $10/mes con alerta de forecast al 80%
3. Una CloudWatch Billing Alarm que alerte si el gasto estimado supera $5

Esta configuracion debe mantenerse dentro del Free Tier de AWS (10 alarmas, 2 budgets gratuitos, 1000 notificaciones SNS email/mes).

## Glosario

- **SNS_Topic**: Topico de Amazon Simple Notification Service usado para enviar notificaciones por email.
- **SNS_Subscription**: Suscripcion a un SNS Topic que define el protocolo (email) y el destinatario.
- **CfnBudget**: Recurso de CloudFormation L1 en CDK para crear AWS Budgets (no existe L2).
- **Billing_Alarm**: Alarma de CloudWatch sobre la metrica `AWS/Billing > EstimatedCharges`.
- **EstimatedCharges**: Metrica de CloudWatch que refleja los cargos estimados acumulados en el ciclo de facturacion actual. Solo disponible en us-east-1.
- **Forecast_Alert**: Notificacion que se dispara cuando el gasto proyectado (forecast) supera un porcentaje del budget.
- **Free_Tier_Budget**: Los primeros 2 budgets activos por cuenta son gratuitos (62 budget-days/mes).
- **Zero_Spend_Budget**: Budget existente manual que alerta al primer centavo de gasto real.

---

## Requisitos

### Requisito 1: SNS Topic para Alertas de Billing

**User Story:** Como administrador de infraestructura, quiero un topico SNS centralizado para notificaciones de billing, para que todas las alertas de costos lleguen a un unico canal configurable sin duplicar suscriptores en cada recurso.

#### Criterios de Aceptacion

1. THE PaHoyBillingConstruct SHALL crear un SNS_Topic con display name `PaHoy Billing Alerts`.
2. THE SNS_Topic SHALL tener al menos una SNS_Subscription de tipo email configurable via props del construct.
3. THE SNS_Topic SHALL configurar una policy que permita a los servicios `budgets.amazonaws.com` y `cloudwatch.amazonaws.com` publicar mensajes.
4. WHEN la infraestructura es desplegada, THE PaHoyInfraStack SHALL exponer el ARN del SNS_Topic como CfnOutput con el identificador `PaHoyBillingTopicArn`.

---

### Requisito 2: AWS Budget con Threshold de Forecast

**User Story:** Como administrador de infraestructura, quiero un budget mensual con alerta de forecast, para recibir una notificacion anticipada cuando el gasto proyectado del mes supere el umbral definido, permitiendome tomar accion antes de incurrir en costos inesperados.

#### Criterios de Aceptacion

1. THE PaHoyBillingConstruct SHALL crear un CfnBudget con budget type `COST` y time unit `MONTHLY`.
2. THE CfnBudget SHALL configurar un budget limit de $10 USD (configurable via props).
3. THE CfnBudget SHALL configurar una notificacion de tipo `FORECASTED` con comparador `GREATER_THAN` al 80% del budget limit.
4. THE CfnBudget SHALL usar el SNS_Topic como subscriber de la notificacion (tipo `SNS`, address = topic ARN).
5. THE CfnBudget SHALL incluir todos los tipos de costo: tax, subscription, upfront, recurring, other subscription, support y discount.
6. IF el numero total de budgets activos en la cuenta (incluyendo el manual existente) excede 2, THEN se incurrira en un costo de $0.02/dia por budget adicional — esto debe documentarse como nota en el construct.

---

### Requisito 3: CloudWatch Billing Alarm

**User Story:** Como administrador de infraestructura, quiero una alarma de CloudWatch sobre el gasto estimado, para tener una segunda linea de defensa que me notifique en tiempo real si los cargos acumulados superan un umbral critico.

#### Criterios de Aceptacion

1. THE PaHoyBillingConstruct SHALL crear una Billing_Alarm sobre la metrica `AWS/Billing` con metric name `EstimatedCharges`.
2. THE Billing_Alarm SHALL usar la dimension `Currency: USD`.
3. THE Billing_Alarm SHALL configurar un threshold de $5 USD (configurable via props).
4. THE Billing_Alarm SHALL usar el statistic `Maximum` con period de 6 horas.
5. THE Billing_Alarm SHALL evaluar 1 periodo para disparar la alarma (evaluationPeriods: 1).
6. THE Billing_Alarm SHALL usar el comparador `GREATER_THAN_THRESHOLD`.
7. THE Billing_Alarm SHALL enviar la accion de alarma al SNS_Topic creado en el Requisito 1.
8. THE Billing_Alarm SHALL incluir un alarm description descriptivo en espanol.
9. WHEN la Billing_Alarm se crea, el stack o construct que la contiene MUST estar desplegado en la region `us-east-1`, ya que las metricas de billing solo existen en esa region.

---

### Requisito 4: Compatibilidad con Free Tier

**User Story:** Como administrador de infraestructura, quiero que toda la configuracion de billing monitoring se mantenga dentro del Free Tier de AWS, para no generar costos adicionales por el monitoreo mismo.

#### Criterios de Aceptacion

1. THE PaHoyBillingConstruct SHALL usar un maximo de 1 CloudWatch Alarm para billing (de las 10 gratuitas disponibles).
2. THE PaHoyBillingConstruct SHALL crear un maximo de 1 AWS Budget (considerando que ya existe 1 manual, el total sera 2, dentro del limite gratuito).
3. THE PaHoyBillingConstruct SHALL usar notificaciones SNS por email (incluidas en las 1000 gratuitas/mes).
4. THE PaHoyBillingConstruct SHALL documentar en comentarios de codigo los limites de Free Tier relevantes.

---

### Requisito 5: Integracion con el Stack Existente

**User Story:** Como ingeniero de infraestructura, quiero que el construct de billing se integre de forma modular con el stack existente, siguiendo las mismas convenciones de los demas constructs del proyecto.

#### Criterios de Aceptacion

1. THE PaHoyBillingConstruct SHALL implementarse en un archivo separado `lib/constructs/billing.ts`.
2. THE PaHoyBillingConstruct SHALL aceptar props tipadas con una interfaz `PaHoyBillingProps`.
3. THE PaHoyBillingConstruct SHALL exponerse como propiedad publica `billing` en el `PaHoyInfraStack`.
4. THE PaHoyBillingConstruct SHALL seguir el patron de constructs existente (networking, database, auth): clase que extiende `Construct`, props interface, propiedades publicas.
5. WHEN el construct es anadido al stack, THE PaHoyInfraStack SHALL compilar sin errores de TypeScript ejecutando `npx tsc --noEmit`.
6. THE PaHoyBillingConstruct SHALL tener tests unitarios en `test/billing.test.ts` usando CDK Assertions.

---

### Requisito 6: Configurabilidad

**User Story:** Como ingeniero de infraestructura, quiero que los umbrales y destinatarios de las alertas sean configurables via props, para poder ajustarlos sin modificar el codigo del construct.

#### Criterios de Aceptacion

1. THE PaHoyBillingProps SHALL aceptar un parametro `alertEmail: string` para la suscripcion SNS.
2. THE PaHoyBillingProps SHALL aceptar un parametro opcional `budgetLimitUsd` con default de 10.
3. THE PaHoyBillingProps SHALL aceptar un parametro opcional `budgetForecastThresholdPercent` con default de 80.
4. THE PaHoyBillingProps SHALL aceptar un parametro opcional `alarmThresholdUsd` con default de 5.
5. IF `alertEmail` no se proporciona o es vacio, THEN THE PaHoyBillingConstruct SHALL lanzar un error de validacion.
