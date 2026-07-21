# Plan de Implementación: route53-dns-integration

## Resumen

Implementación del construct `PaHoyDnsConstruct` que importa la Hosted Zone existente `pahoy.online` y crea un registro CNAME apuntando `api.pahoy.online` al endpoint del entorno de Elastic Beanstalk. El plan cubre la creación del construct, su integración en el stack principal, y los tests unitarios e integración.

## Tareas

- [x] 1. Crear el archivo del construct DNS con interfaz y clase
  - [x] 1.1 Crear `lib/constructs/dns.ts` con la interfaz `PaHoyDnsProps` y la clase `PaHoyDnsConstruct`
    - Definir la interfaz `PaHoyDnsProps` con la propiedad `environmentUrl: string`
    - Implementar la clase `PaHoyDnsConstruct` que extiende `Construct`
    - Agregar validación de entrada: lanzar `Error('La URL del environment es requerida')` si `environmentUrl` es vacía o solo espacios
    - Importar la Hosted Zone existente con `HostedZone.fromHostedZoneAttributes` usando ID `Z028586932K1LAHMW95VE` y nombre `pahoy.online`
    - Crear el `CnameRecord` con `recordName: 'api'`, `domainName: props.environmentUrl`, y `ttl: Duration.seconds(300)`
    - Exponer `hostedZone` (tipo `IHostedZone`) y `cnameRecord` (tipo `CnameRecord`) como propiedades `public readonly`
    - _Requisitos: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

- [x] 2. Integrar el construct DNS en el stack principal
  - [x] 2.1 Modificar `lib/pahoy-infra-stack.ts` para importar e instanciar `PaHoyDnsConstruct`
    - Agregar import de `PaHoyDnsConstruct` desde `'./constructs/dns'`
    - Agregar propiedad `public readonly dns: PaHoyDnsConstruct` en la clase del stack
    - Instanciar el construct después del ElasticBeanstalk y antes del GitHubOidc: `this.dns = new PaHoyDnsConstruct(this, 'Dns', { environmentUrl: this.elasticBeanstalk.environment.attrEndpointUrl })`
    - Agregar `CfnOutput` con logical ID `PaHoyApiDomainUrl` y valor `'api.pahoy.online'`
    - _Requisitos: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 3. Checkpoint - Verificar que el proyecto compila correctamente
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Escribir tests unitarios para el construct DNS
  - [ ] 4.1 Crear `test/dns.test.ts` con tests de CDK Assertions para el construct aislado
    - Crear test setup con `beforeAll` que instancie `PaHoyDnsConstruct` en un stack de prueba con `environmentUrl` de ejemplo
    - Test: no se crea un recurso `AWS::Route53::HostedZone` (valida importación, no creación)
    - Test: se crea un `AWS::Route53::RecordSet` de tipo `CNAME`
    - Test: el RecordSet tiene `Name` que comienza con `api.`
    - Test: el RecordSet referencia la Hosted Zone ID correcta (`Z028586932K1LAHMW95VE`)
    - Test: el RecordSet tiene TTL de `300`
    - Test: lanza error si `environmentUrl` es cadena vacía `''`
    - Test: lanza error si `environmentUrl` es solo espacios `'   '`
    - Test: las propiedades `hostedZone` y `cnameRecord` son accesibles en la instancia del construct
    - _Requisitos: 1.1, 1.2, 1.3, 2.1, 2.3, 2.5, 4.6, 4.7_

  - [ ]* 4.2 Escribir test de integración verificando CfnOutput en el stack completo
    - Agregar en `test/dns.test.ts` (o `test/stack.test.ts`) un test que instancie `PaHoyInfraStack` completo
    - Verificar que el template generado contiene un `Output` con logical ID `PaHoyApiDomainUrl` y valor `api.pahoy.online`
    - Verificar que el stack completo sintetiza sin errores con el construct DNS integrado
    - _Requisitos: 3.1, 3.3_

- [ ] 5. Checkpoint final - Verificar que todos los tests pasan
  - Ensure all tests pass, ask the user if questions arise.

## Notas

- Las tareas marcadas con `*` son opcionales y pueden omitirse para un MVP más rápido
- Cada tarea referencia requisitos específicos para trazabilidad
- Los checkpoints aseguran validación incremental
- No se usan Property-Based Tests porque este feature es IaC declarativa — se valida con CDK Assertions
- El framework de testing (Jest + aws-cdk-lib/assertions) ya está configurado en el proyecto

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["4.1"] },
    { "id": 3, "tasks": ["4.2"] }
  ]
}
```
