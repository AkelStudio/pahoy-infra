# Implementation Plan: PaHoy Infraestructura Modular

## Overview

Refactorizar el stack monolítico `PaHoyInfraStack` en tres CDK Constructs independientes (Networking, Database, Auth), agregar parametrización por entorno, securizar credenciales de Google OAuth desde Secrets Manager, y reorganizar los tests por dominio. Cada tarea construye sobre las anteriores para lograr una migración incremental sin romper el despliegue.

## Tasks

- [x] 1. Crear estructura de directorios y constructs base
  - [x] 1.1 Crear directorio `lib/constructs/` y archivo `networking.ts` con la clase `PaHoyNetworkingConstruct`
    - Definir la interfaz `PaHoyNetworkingProps` con `maxAzs` (default 1) y `natGateways` (default 0)
    - Implementar la clase que crea VPC con 1 AZ, 0 NAT Gateways, subnet pública /24 y subnet aislada /24
    - Exportar la propiedad pública `vpc: ec2.Vpc`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 6.1_

  - [x] 1.2 Crear archivo `lib/constructs/database.ts` con la clase `PaHoyDatabaseConstruct`
    - Definir la interfaz `PaHoyDatabaseProps` con `vpc: ec2.IVpc` y `environment: 'development' | 'production'`
    - Implementar la clase que crea RDS PostgreSQL 18.3, t3.micro, 20GB GP2, multiAz false, en subnet aislada
    - Configurar `rds.Credentials.fromUsername` con secretName `PaHoyDbCredentials`
    - Aplicar `removalPolicy` y `backupRetention` según entorno (DESTROY/0d en dev, RETAIN/7d en prod)
    - Exportar propiedades públicas `instance: rds.DatabaseInstance` y `secret: ISecret | undefined`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 5.2, 5.4, 5.6, 6.2_

  - [x] 1.3 Crear archivo `lib/constructs/auth.ts` con la clase `PaHoyAuthConstruct`
    - Definir la interfaz `PaHoyAuthProps` con `environment`, `googleClientId`, `googleClientSecret: cdk.SecretValue`, `callbackUrls`, `logoutUrls`
    - Implementar User Pool (pahoy-user-pool): auto-registro, email alias, password policy, MFA TOTP opcional, auto-verify email
    - Implementar Cognito Domain (pahoy-auth-login)
    - Implementar Google Identity Provider con mapeo de email, givenName, familyName
    - Implementar User Pool Client sin secret, OAuth authorization code grant, scopes EMAIL/OPENID/PROFILE, callback y logout URLs
    - Agregar dependencia explícita del client sobre el Google provider
    - Aplicar `removalPolicy` según entorno (DESTROY en dev, RETAIN en prod)
    - Exportar propiedades públicas `userPool`, `userPoolClient`, `domain`
    - _Requirements: 3.1–3.17, 5.3, 5.5, 6.3_

- [x] 2. Refactorizar stack principal y agregar validaciones
  - [x] 2.1 Refactorizar `lib/pahoy-infra-stack.ts` para usar los nuevos constructs
    - Definir `PaHoyInfraStackProps extends cdk.StackProps` con `environment` y `googleClientId`
    - Leer `googleClientSecret` desde Secrets Manager usando `cdk.SecretValue.secretsManager()`
    - Validar que `environment` sea `'development'` o `'production'`, lanzar error si no
    - Validar que `googleClientId` no esté vacío, lanzar error si no
    - Instanciar `PaHoyNetworkingConstruct`, `PaHoyDatabaseConstruct`, `PaHoyAuthConstruct`
    - Crear los CfnOutputs: `PaHoyDbSecretName`, `PaHoyUserPoolId`, `PaHoyUserPoolClientId`, `PaHoyLoginDomainUrl`
    - Exportar propiedades públicas `networking`, `database`, `auth`
    - _Requirements: 4.1, 4.2, 4.3, 5.1, 2.9, 2.10, 3.13, 3.14, 3.15, 6.4, 6.5_

  - [x] 2.2 Actualizar `bin/pahoy-infra.ts` para pasar las nuevas props al stack
    - Leer `environment` desde CDK context (`this.node.tryGetContext('env')`) con default `'development'`
    - Leer `googleClientId` desde CDK context o variable de entorno `GOOGLE_CLIENT_ID`
    - Pasar ambos valores a `PaHoyInfraStackProps`
    - _Requirements: 4.1, 5.1_

- [x] 3. Checkpoint - Verificar compilación
  - Ejecutar `npx tsc --noEmit` para verificar que todo compila sin errores. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implementar tests por dominio
  - [x] 4.1 Crear `test/networking.test.ts` con CDK Assertions
    - Verificar que VPC tiene 1 AZ y 0 NAT Gateways
    - Verificar que existe subnet pública y subnet aislada con CIDR /24
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x] 4.2 Crear `test/database.test.ts` con CDK Assertions
    - Verificar PostgreSQL 18.3, t3.micro, 20GB GP2, multiAz false
    - Verificar que RDS está en subnet aislada
    - Verificar secret con nombre `PaHoyDbCredentials`
    - Verificar removalPolicy DESTROY en development y RETAIN en production
    - Verificar backupRetention 0 en development y 7 en production
    - _Requirements: 2.1–2.8, 5.2, 5.4, 5.6_

  - [x] 4.3 Crear `test/auth.test.ts` con CDK Assertions
    - Verificar User Pool con nombre, auto-registro, email alias, password policy, MFA TOTP
    - Verificar Google Identity Provider con mapeo de atributos
    - Verificar User Pool Client sin secret, con OAuth scopes y callback URLs
    - Verificar Cognito Domain con prefijo correcto
    - Verificar removalPolicy según entorno
    - _Requirements: 3.1–3.17, 5.3, 5.5_

  - [x] 4.4 Crear `test/stack.test.ts` con tests de integración del stack completo
    - Verificar que todos los CfnOutputs están presentes (PaHoyDbSecretName, PaHoyUserPoolId, PaHoyUserPoolClientId, PaHoyLoginDomainUrl)
    - Verificar validación de environment inválido lanza error
    - Verificar validación de googleClientId vacío lanza error
    - Verificar que el stack sintetiza correctamente con parámetros válidos
    - _Requirements: 2.9, 2.10, 3.13, 3.14, 3.15, 4.3, 5.1_

- [x] 5. Checkpoint final - Ejecutar suite completa de tests
  - Ejecutar `npx jest` para verificar que todos los tests pasan. Ensure all tests pass, ask the user if questions arise.

## Notes

- El proyecto ya usa TypeScript con Jest y SWC configurados
- No se usa Property-Based Testing porque es un proyecto IaC declarativo
- Las credenciales de Google OAuth actualmente están hardcodeadas en el código — la refactorización las mueve a Secrets Manager
- El archivo `client_secret_*.json` en la raíz del repo debería añadirse a `.gitignore` después de migrar las credenciales a Secrets Manager
- Cada task referencia requisitos específicos para trazabilidad
- Los checkpoints validan progreso incremental

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2"] },
    { "id": 4, "tasks": ["4.1", "4.2", "4.3", "4.4"] }
  ]
}
```
