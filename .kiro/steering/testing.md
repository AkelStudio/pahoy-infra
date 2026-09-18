---
inclusion: fileMatch
fileMatchPattern: "test/**"
---

# Convenciones de Testing - PaHoy Infra

## Stack Tecnologico de Tests

- **Framework**: Jest 30
- **Transformer**: SWC (`@swc/jest`) para compilacion rapida de TypeScript
- **Assertions CDK**: `aws-cdk-lib/assertions` (Template, Match)
- **Cleanup**: `aws-cdk-lib/testhelpers/jest-autoclean` (configurado en setupFilesAfterEnv)

## Ejecutar Tests

```bash
npm test              # Ejecutar todos los tests
npx jest <archivo>    # Ejecutar un archivo especifico
npx jest --watch      # Modo watch (solo en terminal manual)
```

## Estructura de Archivos de Test

- Ubicacion: `test/<nombre-construct>.test.ts`
- Un archivo de test por construct
- Archivo `test/stack.test.ts` para tests de integracion del stack completo

## Patron de Test para Constructs

```typescript
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoy<Nombre>Construct } from '../lib/constructs/<nombre>';

describe('PaHoy<Nombre>Construct', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'TestStack');
    new PaHoy<Nombre>Construct(stack, 'Test<Nombre>', {
      // props requeridas
    });
    template = Template.fromStack(stack);
  });

  test('crea el recurso esperado (Req X.Y)', () => {
    template.resourceCountIs('AWS::<Servicio>::<Recurso>', 1);
  });

  test('configura la propiedad correctamente (Req X.Y)', () => {
    template.hasResourceProperties('AWS::<Servicio>::<Recurso>', {
      PropertyName: 'expected-value',
    });
  });
});
```

## Patron de Test para el Stack Completo

```typescript
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { PaHoyInfraStack } from '../lib/pahoy-infra-stack';

describe('PaHoyInfraStack', () => {
  let template: Template;

  beforeAll(() => {
    const app = new cdk.App();
    const stack = new PaHoyInfraStack(app, 'TestStack', {
      environment: 'development',
      githubOrg: 'test-org',
      githubRepo: 'test-repo',
      alertEmail: 'test@example.com',
    });
    template = Template.fromStack(stack);
  });

  test('genera el template sin errores', () => {
    expect(template.toJSON()).toBeDefined();
  });
});
```

> Los tests del stack completo requieren que existan `docker/docker-compose.aws.yml` y
> `docker/nginx.conf`, porque el stack los lee con `fs.readFileSync` durante el synth.

## API de Assertions Usadas

### Conteo de recursos
```typescript
template.resourceCountIs('AWS::EC2::VPC', 1);
```

### Propiedades de recursos
```typescript
template.hasResourceProperties('AWS::RDS::DBInstance', {
  Engine: 'postgres',
  DBInstanceClass: 'db.t4g.micro',
});
```

### Verificar outputs
```typescript
template.hasOutput('PaHoyDbSecretName', {
  Value: Match.anyValue(),
});
```

### Match parcial
```typescript
import { Match } from 'aws-cdk-lib/assertions';

template.hasResourceProperties('AWS::IAM::Role', {
  AssumeRolePolicyDocument: Match.objectLike({
    Statement: Match.arrayWith([
      Match.objectLike({
        Action: 'sts:AssumeRoleWithWebIdentity',
      }),
    ]),
  }),
});
```

## Convenciones de Nombrado en Tests

- `describe`: Nombre de la clase del construct (`PaHoy<Nombre>Construct`)
- `test`: Descripcion en espanol de lo que verifica, con referencia al requisito entre parentesis `(Req X.Y)`
- Variables de setup: `template`, `app`, `stack`
- ID del stack en tests: `'TestStack'`
- ID del construct en tests: `'Test<Nombre>'`

## Cuando los Constructs Necesitan Dependencias

Si un construct necesita recursos de otro (ej: VPC), crear el recurso dependencia en el setup:

```typescript
beforeAll(() => {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'TestStack');

  // Crear dependencias primero
  const networking = new PaHoyNetworkingConstruct(stack, 'TestNetworking');

  // Construct bajo test
  new PaHoyDatabaseConstruct(stack, 'TestDatabase', {
    vpc: networking.vpc,
    environment: 'development',
  });

  template = Template.fromStack(stack);
});
```

## Reglas

- Cada construct nuevo debe tener su archivo de test correspondiente
- Usar `beforeAll` (no `beforeEach`) para sintetizar el template una sola vez
- No mockear servicios AWS; usar `Template.fromStack()` para assertions sobre el template CloudFormation generado
- Los tests verifican la estructura del template, no el comportamiento en runtime
- Mantener tests independientes entre si (no compartir estado mutable entre `test()`)
