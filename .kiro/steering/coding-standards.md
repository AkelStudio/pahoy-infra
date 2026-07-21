# Estandares de Codigo - PaHoy Infra

## TypeScript

- Target: ES2022, module: NodeNext, moduleResolution: NodeNext
- Strict mode habilitado (`strict: true`, `noImplicitAny`, `strictNullChecks`, `noImplicitReturns`)
- No se emite JS (`noEmit: true`); la ejecucion es via `tsx` directamente
- Imports usan extensiones `.js` cuando se requiere (NodeNext resolution)

## Convenciones de Nombrado

### Constructs

- Clase: `PaHoy<Nombre>Construct` (PascalCase con prefijo PaHoy)
- Archivo: `lib/constructs/<nombre>.ts` (kebab-case, sin prefijo)
- ID logico dentro del construct: `PaHoy<Recurso>` (ej: `PaHoyVpc`, `PaHoyDatabase`, `PaHoyUserPool`)

### Interfaces de Props

- Nombre: `PaHoy<Nombre>Props` (ej: `PaHoyDatabaseProps`, `PaHoyAuthProps`)
- Propiedades `readonly`
- Valores opcionales con `?` y documentados con comentario `// default: <valor>`

### Stack

- Clase: `PaHoyInfraStack`
- Props extiende `cdk.StackProps` con interfaz propia `PaHoyInfraStackProps`
- Expone constructs como propiedades publicas `readonly`

### CfnOutputs

- Prefijo `PaHoy` seguido de nombre descriptivo (ej: `PaHoyDbSecretName`, `PaHoyUserPoolId`)

## Estructura de un Construct

```typescript
import * as cdk from 'aws-cdk-lib';
import * as <servicio> from 'aws-cdk-lib/aws-<servicio>';
import { Construct } from 'constructs';

export interface PaHoy<Nombre>Props {
  readonly propRequerida: string;
  readonly propOpcional?: number;  // default: 10
}

export class PaHoy<Nombre>Construct extends Construct {
  public readonly recursoExpuesto: <tipo>;

  constructor(scope: Construct, id: string, props: PaHoy<Nombre>Props) {
    super(scope, id);

    const valorLocal = props.propOpcional ?? 10;

    this.recursoExpuesto = new <servicio>.<Recurso>(this, 'NombreLogico', {
      // configuracion
    });
  }
}
```

## Patrones CDK Usados

### Imports

- Usar namespace imports: `import * as ec2 from 'aws-cdk-lib/aws-ec2'`
- Nunca destructuring directo de `aws-cdk-lib/aws-*`
- `aws-cdk-lib` se importa como `cdk`
- `constructs` se importa solo `{ Construct }`

### Props con defaults

- Usar nullish coalescing: `props.valor ?? defaultValue`
- No usar `||` para defaults (puede fallar con valores falsy validos)

### Environment-aware

- Distinguir `development` vs `production` con variable `isDevelopment`
- `RemovalPolicy.DESTROY` en development, `RemovalPolicy.RETAIN` en production
- Backup retention: 0 dias en development, 7 en production

### Secrets

- Usar `cdk.SecretValue.secretsManager()` para referenciar secrets existentes
- Usar `Credentials.fromGeneratedSecret()` para credenciales auto-generadas por CDK

### Dependencias explicitas

- Usar `resource.node.addDependency(otroRecurso)` cuando CloudFormation no infiere la dependencia
- Usar `cfnResource.addDependency(otroCfnResource)` para recursos L1 (Cfn)

## Reglas Generales

- Idioma del codigo: ingles para nombres de variables, clases, y propiedades
- Idioma de comentarios y mensajes de error: espanol
- No usar `any` (strict mode lo prohíbe)
- Preferir L2 constructs sobre L1 (Cfn) cuando esten disponibles
- Usar L1 solo cuando el L2 no expone la funcionalidad necesaria (ej: Elastic Beanstalk)
- Validar props requeridas en el constructor del stack con mensajes de error claros en espanol
- Exponer recursos importantes como propiedades `public readonly` para permitir composicion
