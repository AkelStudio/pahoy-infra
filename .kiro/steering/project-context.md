# PaHoy Infra - Contexto del Proyecto

## Descripcion General

PaHoy Infra es un proyecto de infraestructura como codigo (IaC) que despliega los recursos AWS necesarios para la aplicacion PaHoy usando AWS CDK con TypeScript.

El backend es un **monolito modular Node.js 24 + TypeScript** (ADR 0005): API REST (`apps/api`, :4000) + gateway Socket.IO (`apps/gateway`, :4001), con PostgreSQL/PostGIS, Redis y S3 privado. El deploy de development es un **host EC2 unico con Docker Compose** (decision D1), imagenes en **ECR** y secretos en **SSM SecureStrings**. No hay Elastic Beanstalk ni Cognito.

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
| `PaHoyEcrConstruct` | ECR | Repos `pahoy-api` y `pahoy-gateway` (scan on push, ultimas 5 imagenes) |
| `PaHoyImageStorageConstruct` | S3 privado | Media con CORS para uploads presignados |
| `PaHoySecretsConstruct` | IAM user + SSM | Credenciales S3 para el backend en SecureString |
| `PaHoyEc2DockerConstruct` | EC2 + Docker Compose + EIP | nginx + api + gateway + redis + one-shots; `origin.pahoy.online` |
| `PaHoyApiCloudFrontConstruct` | CloudFront | HTTPS termination para api.pahoy.online (sin cache) |
| `PaHoySpaHostingConstruct` | S3 + CloudFront | SPA (`app.pahoy.online`) y landing (`pahoy.online`) |
| `PaHoyGitHubOidcConstruct` | IAM OIDC + roles | Deploy backend (ECR + SSM), frontend y landing |
| `PaHoyBillingConstruct` | Budget + CloudWatch + SNS | Alertas de costo |

## Estructura del Proyecto

```
pahoy-infra/
  bin/pahoy-infra.ts          # Entry point del CDK App
  docker/
    docker-compose.aws.yml    # Stack inyectado en el user-data de EC2
    nginx.conf                # /v1 → api, /socket.io → gateway
  lib/
    pahoy-infra-stack.ts      # Stack principal (orquesta constructs)
    constructs/
      api-cloudfront.ts       # CloudFront para api.pahoy.online
      billing.ts              # Billing monitoring
      database.ts             # RDS PostgreSQL
      dns.ts                  # Route53 Hosted Zone
      ec2-docker.ts           # EC2 + Docker Compose + EIP + origin DNS
      ecr.ts                  # Repos ECR
      github-oidc.ts          # GitHub OIDC + deploy roles
      image-storage.ts        # S3 privado de media + CORS
      networking.ts           # VPC, subnets
      secrets.ts              # IAM user S3 + SSM SecureStrings
      spa-hosting.ts          # S3 + CloudFront + ACM + Route53
  test/                       # Tests unitarios por construct
```

## Parametros de Contexto CDK

El stack recibe configuracion via contexto CDK (`-c`) o variables de entorno:

| Parametro | Variable de Entorno | Requerido | Default |
|-----------|-------------------|-----------|---------|
| `githubOrg` | `GITHUB_ORG` | Si | - |
| `githubRepo` | `GITHUB_REPO` | Si | - |
| `githubBranch` | `GITHUB_BRANCH` | No | `main` |
| `env` | - | No | `development` |
| `alertEmail` | `ALERT_EMAIL` | Si | - |

## Consideraciones de Diseno

- **Free Tier**: Todo esta optimizado para mantenerse dentro del free tier de AWS.
- **Sin NAT Gateway**: Evita el costo de ~$32/mes por NAT Gateway.
- **Host unico con Docker Compose**: sin ALB, sin Fargate, sin ElastiCache.
- **Sin SSH**: acceso via SSM Session Manager; ingress :80 solo desde el prefix list de CloudFront.
- **IMDSv2 obligatorio** en la instancia.
- **Graviton (T4G)**: instancias ARM para RDS con mejor precio/rendimiento.
- **Single AZ para development**: Minimiza costos en desarrollo.
- **Removal Policy**: DESTROY en development, RETAIN en production.
- **Secretos**: RDS genera `PaHoyDbCredentials`; `DATABASE_URL` se arma en el boot. JWT/TOTP y claves S3 en SSM SecureStrings.

## Dependencias Entre Constructs

```
Networking (VPC)
  ├── Database (necesita VPC, subnet isolada)
  │     └── Ec2Docker (necesita DB security group + secret)
  ├── Ecr (repos)
  ├── ImageStorage (S3 privado)
  │     └── Secrets (IAM user sobre el bucket)
  │           └── Ec2Docker (lee SSM)
  ├── Dns (hosted zone)
  │     ├── ApiCloudFront (origin = Ec2Docker)
  │     ├── SpaHosting / LandingHosting
  │     └── Ec2Docker (record origin)
  └── Ec2Docker → GitHubOidc (ECR ARNs + instance ARN)
```
