# PaHoy Infra - Contexto del Proyecto

## Descripcion General

PaHoy Infra es un proyecto de infraestructura como codigo (IaC) que despliega los recursos AWS necesarios para la aplicacion PaHoy usando AWS CDK con TypeScript.

La aplicacion principal es una API Django (Python 3.12) desplegada en Elastic Beanstalk, con autenticacion via Cognito y base de datos PostgreSQL en RDS.

## Stack Tecnologico

- **IaC**: AWS CDK v2 (TypeScript)
- **Runtime**: Node.js con tsx para ejecucion directa de TypeScript
- **TypeScript**: v7.x con target ES2022, module NodeNext
- **Testing**: Jest 30 con SWC como transformer
- **Package Manager**: npm

## Arquitectura de Recursos AWS

| Construct | Recurso | Proposito |
|-----------|---------|-----------|
| `PaHoyNetworkingConstruct` | VPC | 2 AZs, subnets publica + isolada, sin NAT Gateway |
| `PaHoyDatabaseConstruct` | RDS PostgreSQL 18.3 | db.t4g.micro, 20GB gp3, subnet isolada |
| `PaHoyAuthConstruct` | Cognito User Pool | Google como Social Provider nativo, MFA opcional |
| `PaHoyElasticBeanstalkConstruct` | Elastic Beanstalk | Python 3.12/Django, single-instance t3.micro, subnet publica |
| `PaHoyGitHubOidcConstruct` | IAM OIDC + Role | Deploy desde GitHub Actions sin credenciales estaticas |

## Estructura del Proyecto

```
pahoy-infra/
  bin/pahoy-infra.ts          # Entry point del CDK App
  lib/
    pahoy-infra-stack.ts      # Stack principal (orquesta constructs)
    constructs/
      auth.ts                 # Cognito + Google Social Provider
      database.ts             # RDS PostgreSQL
      elastic-beanstalk.ts    # EB App, Environment, IAM roles
      github-oidc.ts          # GitHub OIDC Provider + Deploy Role
      networking.ts           # VPC, subnets
  test/                       # Tests unitarios por construct
```

## Parametros de Contexto CDK

El stack recibe configuracion via contexto CDK (`-c`) o variables de entorno:

| Parametro | Variable de Entorno | Requerido | Default |
|-----------|-------------------|-----------|---------|
| `googleClientId` | `GOOGLE_CLIENT_ID` | Si | - |
| `githubOrg` | `GITHUB_ORG` | Si | - |
| `githubRepo` | `GITHUB_REPO` | Si | - |
| `githubBranch` | `GITHUB_BRANCH` | No | `main` |
| `env` | - | No | `development` |

## Consideraciones de Diseno

- **Free Tier**: Todo esta optimizado para mantenerse dentro del free tier de AWS.
- **Sin NAT Gateway**: Evita el costo de ~$32/mes por NAT Gateway.
- **Cognito Social Provider nativo**: Google configurado como Social Provider (no OIDC generico) para 10,000 MAUs gratuitos.
- **Graviton (T4G)**: Instancias ARM para RDS con mejor precio/rendimiento.
- **Single AZ para development**: Minimiza costos en desarrollo.
- **Removal Policy**: DESTROY en development, RETAIN en production.
- **Secrets Manager**: Se usan 2 secrets (DB credentials generado por CDK + Google OAuth manual).

## Dependencias Entre Constructs

```
Networking (VPC)
  ├── Database (necesita VPC, subnet isolada)
  │     └── ElasticBeanstalk (necesita DB security group + secret)
  │           └── GitHubOidc (necesita EB app/env names)
  └── ElasticBeanstalk (necesita VPC, subnet publica)
Auth (independiente de networking)
```
