# Documento de Diseño: route53-dns-integration

## Visión General

Este diseño describe la integración de Route 53 en el proyecto CDK de PaHoy. Se creará un nuevo construct (`PaHoyDnsConstruct`) que importa la Hosted Zone existente `pahoy.online` y crea un registro CNAME que apunta `api.pahoy.online` al endpoint del entorno de Elastic Beanstalk.

El construct sigue el patrón establecido por los demás constructs del proyecto (`networking.ts`, `auth.ts`, `elastic-beanstalk.ts`): clase exportada que extiende `Construct`, interfaz de props, y exposición de recursos como propiedades públicas de solo lectura.

### Decisiones de Diseño Clave

1. **Importar en vez de crear**: La Hosted Zone ya existe en la cuenta, por lo que se usa `HostedZone.fromHostedZoneAttributes` para referenciarla sin recrearla.
2. **CNAME en vez de A/ALIAS**: El entorno EB es SingleInstance (sin ALB), por lo que un registro CNAME es la opción correcta para apuntar al endpoint URL del entorno.
3. **Validación de entrada**: El construct valida que `environmentUrl` no sea vacía ni solo espacios, lanzando un error explícito si no se cumple.
4. **TTL de 300 segundos**: Balance entre propagación rápida de cambios y carga en resolvers DNS.

---

## Arquitectura

### Diagrama de Componentes

```mermaid
graph TD
    Stack[PaHoyInfraStack]
    
    Stack --> Net[PaHoyNetworkingConstruct<br/>'Networking']
    Stack --> DB[PaHoyDatabaseConstruct<br/>'Database']
    Stack --> Auth[PaHoyAuthConstruct<br/>'Auth']
    Stack --> EB[PaHoyElasticBeanstalkConstruct<br/>'ElasticBeanstalk']
    Stack --> DNS[PaHoyDnsConstruct<br/>'Dns']
    Stack --> GH[PaHoyGitHubOidcConstruct<br/>'GitHubOidc']
    
    EB -->|attrEndpointUrl| DNS
    DNS -->|CnameRecord| R53[Route 53<br/>pahoy.online]
    
    style DNS fill:#f9f,stroke:#333,stroke-width:2px
```

### Flujo de Datos

```mermaid
sequenceDiagram
    participant Stack as PaHoyInfraStack
    participant EB as ElasticBeanstalk Construct
    participant DNS as DNS Construct
    participant R53 as Route 53

    Stack->>EB: Instancia construct EB
    EB-->>Stack: environment.attrEndpointUrl
    Stack->>DNS: new PaHoyDnsConstruct(this, 'Dns', { environmentUrl: eb.environment.attrEndpointUrl })
    DNS->>DNS: Validar environmentUrl
    DNS->>R53: fromHostedZoneAttributes(zone ID + name)
    DNS->>R53: new CnameRecord('api', target: environmentUrl, ttl: 300s)
    DNS-->>Stack: hostedZone, cnameRecord (propiedades públicas)
    Stack->>Stack: new CfnOutput('PaHoyApiDomainUrl', 'api.pahoy.online')
```

---

## Componentes e Interfaces

### Interfaz `PaHoyDnsProps`

```typescript
export interface PaHoyDnsProps {
  /**
   * URL del endpoint del entorno de Elastic Beanstalk.
   * Corresponde a CfnEnvironment.attrEndpointUrl.
   * No puede ser vacía ni compuesta solo de espacios.
   */
  readonly environmentUrl: string;
}
```

### Clase `PaHoyDnsConstruct`

```typescript
import * as cdk from 'aws-cdk-lib';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { Construct } from 'constructs';

export class PaHoyDnsConstruct extends Construct {
  /** Referencia a la Hosted Zone importada */
  public readonly hostedZone: route53.IHostedZone;

  /** Registro CNAME creado para api.pahoy.online */
  public readonly cnameRecord: route53.CnameRecord;

  constructor(scope: Construct, id: string, props: PaHoyDnsProps) {
    super(scope, id);

    // Validación de entrada
    if (!props.environmentUrl || props.environmentUrl.trim() === '') {
      throw new Error('La URL del environment es requerida');
    }

    // Importar Hosted Zone existente
    this.hostedZone = route53.HostedZone.fromHostedZoneAttributes(this, 'PaHoyHostedZone', {
      hostedZoneId: 'Z028586932K1LAHMW95VE',
      zoneName: 'pahoy.online',
    });

    // Crear registro CNAME
    this.cnameRecord = new route53.CnameRecord(this, 'ApiCnameRecord', {
      zone: this.hostedZone,
      recordName: 'api',
      domainName: props.environmentUrl,
      ttl: cdk.Duration.seconds(300),
    });
  }
}
```

### Integración en el Stack

El construct DNS se instancia después del ElasticBeanstalk y antes del GitHubOidc:

```typescript
// En pahoy-infra-stack.ts
import { PaHoyDnsConstruct } from './constructs/dns';

// ...dentro del constructor del stack:
this.dns = new PaHoyDnsConstruct(this, 'Dns', {
  environmentUrl: this.elasticBeanstalk.environment.attrEndpointUrl,
});

// CfnOutput
new cdk.CfnOutput(this, 'PaHoyApiDomainUrl', {
  value: 'api.pahoy.online',
});
```

---

## Modelos de Datos

### Recursos de CloudFormation generados

| Recurso CF | Tipo | Propiedades Clave |
|---|---|---|
| Hosted Zone (importada) | No genera recurso CF | Referencia lógica via `fromHostedZoneAttributes` |
| CNAME Record | `AWS::Route53::RecordSet` | `Type: CNAME`, `Name: api.pahoy.online`, `TTL: 300`, `ResourceRecords: [<EB endpoint>]` |

### Props del Stack (sin cambios)

La interfaz `PaHoyInfraStackProps` no requiere cambios. La URL del endpoint de EB se obtiene internamente del construct de ElasticBeanstalk ya instanciado.

### Nueva propiedad en el Stack

```typescript
public readonly dns: PaHoyDnsConstruct;
```

---

## Manejo de Errores

| Escenario | Comportamiento | Mensaje |
|---|---|---|
| `environmentUrl` es `undefined` o `null` | Lanza `Error` en el constructor del construct | `'La URL del environment es requerida'` |
| `environmentUrl` es cadena vacía `''` | Lanza `Error` en el constructor del construct | `'La URL del environment es requerida'` |
| `environmentUrl` es solo espacios `'   '` | Lanza `Error` en el constructor del construct (validación con `.trim()`) | `'La URL del environment es requerida'` |
| Hosted Zone ID inválido | Error en tiempo de deploy (CloudFormation) | Error de CloudFormation indicando zona no encontrada |
| Token de CDK como `environmentUrl` | Se acepta sin validación (los tokens CDK no son cadenas vacías en synth time) | N/A — se resuelve en deploy |

**Nota sobre tokens CDK**: `CfnEnvironment.attrEndpointUrl` es un token de CDK (no se resuelve hasta deploy). La validación `trim() === ''` no se dispara para tokens porque estos se representan como strings no vacíos en synthesis time. Esto es el comportamiento deseado.

---

## Estrategia de Testing

### Por qué no se usan Property-Based Tests

Este feature es **Infraestructura como Código (IaC)**. Los constructs CDK son configuración declarativa, no funciones puras con comportamiento de entrada/salida variable. La estrategia apropiada es:

- **CDK Assertions** (template assertions): verifican que el template de CloudFormation generado contiene los recursos y propiedades esperados.
- **Tests de ejemplo**: verifican casos concretos de validación de entrada.
- **Snapshot test** (opcional): detecta cambios no intencionados en el template.

### Tests Unitarios con CDK Assertions

Los tests se ubicarán en `test/dns.test.ts` siguiendo el patrón existente del proyecto (Jest + `aws-cdk-lib/assertions`).

#### Tests planificados:

| Test | Valida Requisito | Tipo |
|---|---|---|
| El construct no genera un nuevo recurso `AWS::Route53::HostedZone` | 1.1, 1.2 | Template assertion |
| Se crea un `AWS::Route53::RecordSet` de tipo CNAME | 2.1 | Template assertion |
| El RecordSet tiene `Name` que comienza con `api.` | 2.1 | Template assertion |
| El RecordSet referencia la Hosted Zone correcta | 2.1 | Template assertion |
| El RecordSet tiene TTL de 300 | 2.3 | Template assertion |
| Lanza error si `environmentUrl` es vacía | 2.5, 4.7 | Error assertion |
| Lanza error si `environmentUrl` es solo espacios | 2.5, 4.7 | Error assertion |
| `hostedZone` es una propiedad accesible del construct | 1.3 | Unit test |
| `cnameRecord` es una propiedad accesible del construct | 4.6 | Unit test |

#### Ejemplo de estructura de test:

```typescript
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoyDnsConstruct } from '../lib/constructs/dns';

describe('PaHoyDnsConstruct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    new PaHoyDnsConstruct(stack, 'Dns', {
      environmentUrl: 'pahoy-env.us-east-1.elasticbeanstalk.com',
    });
    template = Template.fromStack(stack);
  });

  test('no crea una nueva Hosted Zone (Req 1.1, 1.2)', () => {
    template.resourceCountIs('AWS::Route53::HostedZone', 0);
  });

  test('crea un RecordSet CNAME (Req 2.1)', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      Type: 'CNAME',
    });
  });

  test('el CNAME tiene TTL de 300 segundos (Req 2.3)', () => {
    template.hasResourceProperties('AWS::Route53::RecordSet', {
      TTL: '300',
    });
  });

  test('lanza error si environmentUrl es vacía (Req 2.5)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ErrorStack');
    expect(() => {
      new PaHoyDnsConstruct(stack, 'Dns', { environmentUrl: '' });
    }).toThrow('La URL del environment es requerida');
  });

  test('lanza error si environmentUrl es solo espacios (Req 4.7)', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'ErrorStack2');
    expect(() => {
      new PaHoyDnsConstruct(stack, 'Dns', { environmentUrl: '   ' });
    }).toThrow('La URL del environment es requerida');
  });
});
```

### Test de Integración con el Stack

Se verificará también en `test/stack.test.ts` que el stack completo genera el CfnOutput `PaHoyApiDomainUrl` y que el DNS construct se integra correctamente con el EB construct.

### Herramientas

- **Jest** como test runner (ya configurado en el proyecto)
- **aws-cdk-lib/assertions** para template assertions (`Template`, `Match`)
- Ejecución: `npm test`
