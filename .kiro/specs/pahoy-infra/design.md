# Documento de Diseño Técnico — PaHoy Infraestructura

## Overview

PaHoy Infra es un stack de AWS CDK en TypeScript que provisiona la infraestructura base para la aplicación PaHoy. El diseño prioriza la optimización para el Free Tier de AWS durante desarrollo, mientras mantiene una estructura modular que facilite la evolución hacia producción.

El stack se compone de tres dominios principales implementados como CDK Constructs independientes:
1. **Networking** — VPC con subredes pública e isolada
2. **Database** — RDS PostgreSQL con credenciales en Secrets Manager
3. **Auth** — Cognito User Pool con federación Google OAuth

La configuración es parametrizable por entorno (`development` / `production`), cambiando políticas de retención y backup según corresponda.

### Decisiones de Diseño Clave

| Decisión | Justificación |
|----------|---------------|
| 1 AZ, 0 NAT Gateways | Free Tier: NAT Gateway cuesta ~$32/mes. Una sola AZ es suficiente para desarrollo |
| t3.micro, 20GB GP2 | Dentro de los 750 horas/mes y 20GB del Free Tier de RDS |
| MFA TOTP (no SMS) | SMS tiene costo por mensaje. TOTP es gratis |
| Constructs separados | Permite composición y testing independiente de cada dominio |
| Credenciales Google desde Secrets Manager | Evita exponer secrets en código fuente |

---

## Architecture

### Diagrama de Componentes

```mermaid
graph TB
    subgraph PaHoyInfraStack
        subgraph NetworkingConstruct
            VPC[VPC - 1 AZ]
            PubSubnet[Subnet Publica /24]
            IsoSubnet[Subnet Isolada /24]
            IGW[Internet Gateway]
        end

        subgraph DatabaseConstruct
            RDS[RDS PostgreSQL 18.3 t3.micro 20GB]
            Secret[Secrets Manager PaHoyDbCredentials]
        end

        subgraph AuthConstruct
            UserPool[Cognito User Pool pahoy-user-pool]
            GoogleIDP[Google Identity Provider]
            PoolClient[User Pool Client]
            Domain[Cognito Domain pahoy-auth-login]
        end
    end

    IGW --> PubSubnet
    PubSubnet --> VPC
    IsoSubnet --> VPC
    RDS --> IsoSubnet
    RDS --> Secret
    GoogleIDP --> UserPool
    PoolClient --> UserPool
    PoolClient -.->|depends on| GoogleIDP
    Domain --> UserPool

    ExtGoogle[Google OAuth] --> GoogleIDP
    ExtSM[Secrets Manager Google OAuth Secret] --> UserPool
```

### Flujo de Despliegue

```mermaid
sequenceDiagram
    participant Dev as Desarrollador
    participant CDK as CDK CLI
    participant CF as CloudFormation
    participant AWS as AWS Services

    Dev->>CDK: cdk deploy --context env=development
    CDK->>CDK: Sintesis y validacion de secretos
    CDK->>CF: Template CloudFormation
    CF->>AWS: Crear VPC + Subnets
    CF->>AWS: Crear Secret en SM
    CF->>AWS: Crear RDS Instance
    CF->>AWS: Crear Cognito User Pool
    CF->>AWS: Crear Google IDP
    CF->>AWS: Crear User Pool Client
    CF-->>Dev: CfnOutputs con IDs y URLs
```

---

## Components and Interfaces

### 1. `PaHoyNetworkingConstruct`

**Responsabilidad:** Crear y exponer la VPC con las subredes configuradas.

```typescript
// lib/constructs/networking.ts
export interface PaHoyNetworkingProps {
  readonly maxAzs?: number;       // default: 1
  readonly natGateways?: number;  // default: 0
}

export class PaHoyNetworkingConstruct extends Construct {
  public readonly vpc: ec2.Vpc;

  constructor(scope: Construct, id: string, props?: PaHoyNetworkingProps);
}
```

**Recursos creados:**
- `ec2.Vpc` con 1 AZ, 0 NAT Gateways
- Subnet pública (`/24`, `SubnetType.PUBLIC`)
- Subnet aislada (`/24`, `SubnetType.PRIVATE_ISOLATED`)

---

### 2. `PaHoyDatabaseConstruct`

**Responsabilidad:** Crear la instancia RDS PostgreSQL con credenciales gestionadas.

```typescript
// lib/constructs/database.ts
export interface PaHoyDatabaseProps {
  readonly vpc: ec2.IVpc;
  readonly environment: 'development' | 'production';
}

export class PaHoyDatabaseConstruct extends Construct {
  public readonly instance: rds.DatabaseInstance;
  public readonly secret: secretsmanager.ISecret | undefined;

  constructor(scope: Construct, id: string, props: PaHoyDatabaseProps);
}
```

**Recursos creados:**
- `rds.DatabaseInstance` (PostgreSQL 18.3, t3.micro, 20GB GP2)
- `secretsmanager.Secret` vía `rds.Credentials.fromUsername`

**Configuración por entorno:**
| Propiedad | development | production |
|-----------|-------------|------------|
| removalPolicy | DESTROY | RETAIN |
| backupRetention | 0 días | 7 días |
| multiAz | false | false |

---

### 3. `PaHoyAuthConstruct`

**Responsabilidad:** Crear el User Pool de Cognito con federación Google y cliente OAuth.

```typescript
// lib/constructs/auth.ts
export interface PaHoyAuthProps {
  readonly environment: 'development' | 'production';
  readonly googleClientId: string;
  readonly googleClientSecret: cdk.SecretValue;
  readonly callbackUrls?: string[];
  readonly logoutUrls?: string[];
}

export class PaHoyAuthConstruct extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;
  public readonly domain: cognito.UserPoolDomain;

  constructor(scope: Construct, id: string, props: PaHoyAuthProps);
}
```

**Recursos creados:**
- `cognito.UserPool` (pahoy-user-pool)
- `cognito.UserPoolDomain` (pahoy-auth-login)
- `cognito.UserPoolIdentityProviderGoogle`
- `cognito.UserPoolClient` (sin secret, OAuth authorization code grant)

**Configuración por entorno:**
| Propiedad | development | production |
|-----------|-------------|------------|
| removalPolicy | DESTROY | RETAIN |
| callbackUrls | localhost:3000 | URL producción |

---

### 4. `PaHoyInfraStack` (Stack Principal)

**Responsabilidad:** Orquestar los constructs, inyectar configuración de entorno y exponer outputs.

```typescript
// lib/pahoy-infra-stack.ts
export interface PaHoyInfraStackProps extends cdk.StackProps {
  readonly environment: 'development' | 'production';
  readonly googleClientId: string;
}

export class PaHoyInfraStack extends cdk.Stack {
  public readonly networking: PaHoyNetworkingConstruct;
  public readonly database: PaHoyDatabaseConstruct;
  public readonly auth: PaHoyAuthConstruct;

  constructor(scope: Construct, id: string, props: PaHoyInfraStackProps);
}
```

**CfnOutputs expuestos:**
- `PaHoyDbSecretName` — nombre del secret de DB (o `'No secret found'`)
- `PaHoyUserPoolId` — ID del User Pool
- `PaHoyUserPoolClientId` — ID del client
- `PaHoyLoginDomainUrl` — URL del dominio Cognito

---

## Data Models

### Parámetros de Entrada del Stack

```typescript
interface StackConfig {
  environment: 'development' | 'production';
  googleClientId: string;                    // Desde CDK context o env var
  googleClientSecretArn: string;             // ARN del secret en Secrets Manager
}
```

### Secretos en Secrets Manager

| Secret | Formato | Gestión |
|--------|---------|---------|
| `PaHoyDbCredentials` | `{ username, password, host, port, dbname }` | Auto-generado por RDS |
| `PaHoyGoogleOAuthSecret` | `{ clientSecret }` | Pre-creado manualmente |

### CfnOutputs

| Output Key | Tipo | Ejemplo |
|-----------|------|---------|
| `PaHoyDbSecretName` | string | `PaHoyDbCredentials-xxxxx` |
| `PaHoyUserPoolId` | string | `us-east-1_AbCdEf` |
| `PaHoyUserPoolClientId` | string | `1a2b3c4d5e6f7g` |
| `PaHoyLoginDomainUrl` | string | `pahoy-auth-login.auth.us-east-1.amazoncognito.com` |

---

## Error Handling

### Errores en Tiempo de Síntesis (cdk synth)

| Condición | Comportamiento |
|-----------|---------------|
| Secret de Google OAuth no existe | Error de síntesis con mensaje: `"El secreto de Google OAuth es requerido. Crear en Secrets Manager con ARN esperado."` |
| Parámetro `environment` inválido | Error de síntesis: `"Valor de environment inválido. Valores permitidos: 'development', 'production'"` |
| Google Client ID vacío | Error de síntesis: `"googleClientId es requerido"` |

### Errores en Tiempo de Despliegue

| Condición | Comportamiento |
|-----------|---------------|
| VPC no puede crearse (límite de VPCs) | CloudFormation rollback automático |
| Dominio Cognito ya existe | CloudFormation error — elegir prefijo diferente |
| RDS Instance falla | Rollback, secret se elimina (DESTROY) |

### Estrategia de Validación

Se utiliza validación temprana en los constructores de cada construct:

```typescript
if (!props.environment || !['development', 'production'].includes(props.environment)) {
  throw new Error("Valor de environment inválido. Valores permitidos: 'development', 'production'");
}
```

---

## Testing Strategy

### Por qué no se usa Property-Based Testing

Este proyecto es **Infrastructure as Code (IaC)** con AWS CDK. Los tests no verifican lógica computacional con entradas variables, sino que validan la estructura declarativa del template CloudFormation generado. Property-based testing no es apropiado porque:

- CDK es configuración declarativa, no funciones con input/output variable
- El comportamiento no varía con inputs aleatorios — la configuración es fija
- Los tests verifican que la estructura del template es correcta, no propiedades universales

### Estrategia de Testing Adoptada

#### 1. CDK Assertions (Fine-Grained Tests)

Verifican que recursos específicos existen con las propiedades correctas en el template sintetizado.

**Framework:** `aws-cdk-lib/assertions` (ya incluido en aws-cdk-lib)
**Runner:** Jest con SWC (ya configurado en el proyecto)

```typescript
import { Template } from 'aws-cdk-lib/assertions';
```

**Tests por dominio:**

| Dominio | Tests |
|---------|-------|
| Networking | VPC con 1 AZ, 0 NAT GW, subnet pública, subnet aislada |
| Database | PostgreSQL 18.3, t3.micro, 20GB, multiAz false, removal policy correcta |
| Auth | User Pool con config correcta, Google IDP, Client con OAuth scopes |
| Environments | Políticas de retención cambian según environment |
| Outputs | Todos los CfnOutputs están presentes |

#### 2. Snapshot Tests

Capturan el template completo para detectar cambios inesperados entre commits.

```typescript
expect(template.toJSON()).toMatchSnapshot();
```

#### 3. Tests de Validación

Verifican que errores de síntesis se lanzan correctamente con inputs inválidos.

```typescript
expect(() => {
  new PaHoyInfraStack(app, 'Test', { environment: 'invalid' as any });
}).toThrow(/Valor de environment inválido/);
```

#### 4. Organización de Tests

```
test/
├── networking.test.ts    # Tests del construct de networking
├── database.test.ts      # Tests del construct de database
├── auth.test.ts          # Tests del construct de autenticación
├── stack.test.ts         # Tests de integración del stack completo
└── environments.test.ts  # Tests de configuración por entorno
```

#### 5. Comandos

```bash
# Ejecutar todos los tests
npx jest

# Ejecutar tests de un dominio
npx jest test/networking.test.ts

# Actualizar snapshots
npx jest --updateSnapshot

# Type-check sin compilar
npx tsc --noEmit
```
