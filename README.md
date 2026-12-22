# PaHoy Infra

Infraestructura AWS para PaHoy, desplegada con AWS CDK (TypeScript).

Backend **Node.js 24 + TypeScript** (ADR 0005): API REST (`apps/api`, :4000) + gateway
Socket.IO (`apps/gateway`, :4001), PostgreSQL/PostGIS + Redis + S3 privado. Este repo
despliega un host **EC2 + Docker Compose** (sin Elastic Beanstalk), imagenes en **ECR** y
secretos en **SSM SecureStrings**.

> **Solo development.** No hay postura de produccion disenada aqui.

## Arquitectura

```
                         Route 53  pahoy.online
        ┌───────────────────────┬──────────────────────┬───────────────────────┐
        │ pahoy.online          │ app.pahoy.online     │ api.pahoy.online      │
        ▼                       ▼                      ▼
  CloudFront+ACM          CloudFront+ACM          CloudFront+ACM (sin cache,
  +S3 (landing)           +S3 (SPA)               reenvia /v1 + /socket.io)
                                                          │ HTTP origin :80
                                                          ▼
                                          Route53 origin.pahoy.online → EIP
                                                          │
                                      ┌───────────────────▼───────────────────────┐
                                      │ EC2 t3.micro (AL2023, subnet publica)     │
                                      │  docker compose:                          │
                                      │    nginx :80  → /v1 → api, /socket.io → gw│
                                      │    api (imagen ECR) :4000                 │
                                      │    gateway (imagen ECR) :4001 + redis     │
                                      │    redis:7-alpine (efimero)               │
                                      │    db-extensions / db-index (one-shot)    │
                                      │    migrate (prisma db push + seed)        │
                                      └───────────────┬───────────────────────────┘
                                                      │ 5432 (SG→SG)
                                      ┌───────────────▼───────────────┐
                                      │ RDS PostgreSQL 18.3 (PostGIS) │
                                      │ subnets privado-aisladas      │
                                      └───────────────────────────────┘
   S3 media privado (presigned PUT / 302 GET)   ECR: pahoy-api, pahoy-gateway
   SSM SecureString secrets (/pahoy/dev/*)      GitHub OIDC deploy roles
```

## Dominios

| Dominio | Servicio | Descripcion |
|---------|----------|-------------|
| `pahoy.online` | CloudFront + S3 | Landing page estatica |
| `app.pahoy.online` | CloudFront + S3 | SPA principal |
| `api.pahoy.online` | CloudFront → EC2 :80 | API `/v1` + Socket.IO `/socket.io` (HTTPS) |
| `origin.pahoy.online` | Route 53 A → EIP | Origen HTTP estable de CloudFront |

## Recursos desplegados

| Recurso | Construct | Descripcion |
|---------|-----------|-------------|
| VPC | `PaHoyNetworkingConstruct` | 2 AZs, subnets publica e isolada, sin NAT Gateway |
| Base de datos | `PaHoyDatabaseConstruct` | PostgreSQL 18.3 en RDS (db.t4g.micro, 20GB gp3) |
| ECR | `PaHoyEcrConstruct` | Repos `pahoy-api` y `pahoy-gateway` (scan on push, ultimas 5 imagenes) |
| DNS | `PaHoyDnsConstruct` | Hosted Zone importada (Route53) para pahoy.online |
| Media | `PaHoyImageStorageConstruct` | S3 privado + CORS para uploads presignados |
| Credenciales S3 | `PaHoySecretsConstruct` | IAM user scoped al bucket + claves en SSM SecureString |
| Compute | `PaHoyEc2DockerConstruct` | EC2 t3.micro AL2023 + EIP + Docker Compose + `origin` DNS |
| API CloudFront | `PaHoyApiCloudFrontConstruct` | HTTPS termination para api.pahoy.online (sin cache) |
| SPA Hosting | `PaHoySpaHostingConstruct` | S3 + CloudFront + ACM + Route53 para app.pahoy.online |
| Landing Hosting | `PaHoySpaHostingConstruct` | S3 + CloudFront + ACM + Route53 para pahoy.online |
| GitHub OIDC | `PaHoyGitHubOidcConstruct` | OIDC Provider + roles (backend ECR/SSM, frontend, landing) |
| Billing | `PaHoyBillingConstruct` | SNS Topic + AWS Budget ($10/mes) + CloudWatch Alarm ($5) |

> Cognito y Elastic Beanstalk fueron eliminados; la autenticacion la maneja el backend Node.

## Prerequisitos

- Node.js >= 18
- AWS CDK CLI (`npm install -g aws-cdk`)
- Cuenta AWS con credenciales configuradas
- Hosted Zone existente en Route53 para `pahoy.online` (ID: `Z028586932K1LAHMW95VE`)

## Despliegue

```bash
npm install

# Sintetizar
npx cdk synth -c githubOrg=TU_ORG -c githubRepo=TU_REPO -c alertEmail=tu@email.com

# Desplegar
npx cdk deploy -c githubOrg=TU_ORG -c githubRepo=TU_REPO -c alertEmail=tu@email.com
```

## Parametros de contexto

| Parametro | Requerido | Default | Descripcion |
|-----------|-----------|---------|-------------|
| `githubOrg` | Si | - | Organizacion o usuario de GitHub |
| `githubRepo` | Si | - | Nombre del repositorio backend |
| `githubBranch` | No | `main` | Branch autorizado para deploy |
| `env` | No | `development` | Ambiente (`development` o `production`) |
| `alertEmail` | Si | - | Email para alertas de billing |

> Nota (2026-12-22): la distribución SPA ya no acepta WebACL de WAF (`webAclId`/
> `spaWebAclArn` eliminados); `app.pahoy.online` se sirve sin WebACL.

## Outputs del Stack

| Output | Descripcion |
|--------|-------------|
| `PaHoyDbSecretName` | Secret con credenciales de la DB (fuente de `DATABASE_URL`) |
| `PaHoyApiEcrUri` | URI del repo ECR de la API (`PAHOY_API_ECR_URI`) |
| `PaHoyGatewayEcrUri` | URI del repo ECR del gateway (`PAHOY_GATEWAY_ECR_URI`) |
| `PaHoyInstanceId` | ID de la instancia EC2 (`PAHOY_INSTANCE_ID`) |
| `PaHoyInstancePublicDns` | DNS publico de la instancia |
| `PaHoyOriginDomain` | Dominio origen de CloudFront (`origin.pahoy.online`) |
| `PaHoyMediaBucketName` | Bucket S3 privado de media |
| `PaHoySsmSecretPrefix` | Prefijo SSM de secretos (`/pahoy/dev`) |
| `PaHoyGitHubActionsRoleArn` | Role para deploy backend (ECR + SSM RunCommand) |
| `PaHoyGitHubActionsFrontendRoleArn` | Role para deploy frontend |
| `PaHoyGitHubActionsLandingRoleArn` | Role para deploy landing |
| `PaHoyAwsRegion` | Region AWS del stack |
| `PaHoyApiDomainUrl` | `https://api.pahoy.online` |
| `PaHoySpaUrl` / `PaHoySpaBucketName` / `PaHoyCloudFrontDistributionId` | SPA |
| `PaHoyLandingUrl` / `PaHoyLandingBucketName` / `PaHoyLandingCloudFrontDistributionId` | Landing |
| `PaHoyBillingTopicArn` | ARN del SNS Topic de billing |

## Secretos en runtime

La instancia arma su `.env` en `/opt/pahoy/.env` al primer boot:

- `DATABASE_URL` se **construye a partir** del secret `PaHoyDbCredentials`
  (`username/password/host/port/dbname`); nunca se guarda como URL. Es un secret creado
  por CloudFormation y enriquecido por `AWS::SecretsManager::SecretTargetAttachment`
  (no un master secret administrado por RDS); funcionalmente equivalente para dev.
- `JWT_SECRET` y `TOTP_ENCRYPTION_KEY` se generan una vez (`openssl rand -base64 48`) y se
  guardan como SSM SecureString en `/pahoy/dev/jwt-secret` y `/pahoy/dev/totp-encryption-key`.
- `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` los crea el stack (IAM user scoped al bucket)
  y se guardan en `/pahoy/dev/s3-access-key-id` y `/pahoy/dev/s3-secret-access-key`.

## Orden de bootstrap de la DB

El schema se aplica con `prisma db push` (ADR 0007 enmendado); no hay migraciones. Los
dos fragmentos que `db push` no puede expresar se ejecutan con `psql` respetando el orden de CI:

1. `db-extensions` (antes del push): `CREATE EXTENSION postgis / citext`.
2. `migrate`: `prisma db push` + `db:seed`.
3. `db-index` (despues del push): `CREATE UNIQUE INDEX uq_user_email_lower ON "User" (lower(email::text))`.

## Notas del host EC2

- **Swap de 2 GiB** (`/swapfile`) porque `t3.micro` tiene 1 GiB, mas `mem_limit`s
  acotados por contenedor y `NODE_OPTIONS=--max-old-space-size` para la API/gateway.
- **`pahoy-compose.service`** (systemd oneshot) levanta el stack en cada boot,
  re-autentica contra ECR (`ExecStartPre`, tolerante a fallos) y sobrevive reemplazos
  de instancia. El primer boot no falla si aun no hay imagenes en ECR.
- **Sin SSH**: acceso via SSM Session Manager; ingress `:80` solo desde el prefix list
  de CloudFront; IMDSv2 obligatorio.

## GitHub Actions - Configuracion por repositorio

### Backend (`pahoy-backend`) - Imagenes a ECR + SSM RunCommand

Workflow: `.github/workflows/deploy.yml` (anadido por el rediseno).

Construye `infra/Dockerfile.api` y `infra/Dockerfile.gateway` (amd64 nativo), los publica
en ECR con tag `latest` y luego actualiza el host:

```bash
aws ssm send-command --document-name AWS-RunShellScript \
  --instance-ids "$PAHOY_INSTANCE_ID" \
  --parameters 'commands=["cd /opt/pahoy && docker compose pull && docker compose up -d --remove-orphans"]'
```

**Secrets:** `AWS_ROLE_ARN`, `AWS_REGION`, `PAHOY_API_ECR_URI`, `PAHOY_GATEWAY_ECR_URI`,
`PAHOY_INSTANCE_ID`.

### Frontend (`pahoy-front`) - Deploy a app.pahoy.online

El build necesita **dos** origins: `VITE_API_URL` y `VITE_SOCKET_URL`
(ambos `https://api.pahoy.online`), mas `VITE_API_PREFIX=/v1`.

**Secrets:** `AWS_ROLE_ARN` = `PaHoyGitHubActionsFrontendRoleArn`, `S3_BUCKET` =
`PaHoySpaBucketName`, `CLOUDFRONT_DISTRIBUTION_ID` = `PaHoyCloudFrontDistributionId`,
`VITE_API_URL`, `VITE_SOCKET_URL`.

### Landing (`pahoy-landing`) - Deploy a pahoy.online

Sin cambios. **Secrets:** `AWS_ROLE_ARN` = `PaHoyGitHubActionsLandingRoleArn`, `S3_BUCKET` =
`PaHoyLandingBucketName`, `CLOUDFRONT_DISTRIBUTION_ID` = `PaHoyLandingCloudFrontDistributionId`.

## Consideraciones de Free Tier

| Recurso | Limite gratuito | Expira |
|---------|----------------|--------|
| CloudFront | 1 TB transfer + 10M requests/mes | Nunca |
| S3 | 5 GB + 20,000 GET + 2,000 PUT | 12 meses |
| ACM | Certificados gratuitos con CloudFront | Nunca |
| RDS | db.t4g.micro 750 hrs/mes + 20GB | 12 meses |
| EC2 | t3.micro 750 hrs/mes + 750 hrs de IPv4 publica | 12 meses |
| VPC | Sin NAT Gateway (ahorro ~$32/mes) | N/A |
| ECR | 500 MB/mes (private) | 12 meses |
| Secrets Manager | 1 secret (DB) $0.40/mes | 30 dias trial |
| Route 53 | $0.50/mes por hosted zone | Sin free tier |

> Nota de IPv4: toda IPv4 publica (incluida una Elastic IP asociada) cuesta
> **$0.005/hora** fuera del free tier de EC2; el free tier incluye 750 horas/mes de
> IPv4 publica para cuentas EC2 free-tier.

## Estructura del proyecto

```
pahoy-infra/
  bin/                        # Entry point del CDK App
  docker/
    docker-compose.aws.yml    # Stack inyectado en el user-data de EC2
    nginx.conf                # /v1 → api, /socket.io → gateway
  lib/
    constructs/
      api-cloudfront.ts       # CloudFront para api.pahoy.online
      billing.ts              # Billing monitoring
      database.ts             # RDS PostgreSQL
      dns.ts                  # Route53 Hosted Zone
      ec2-docker.ts           # EC2 + Docker Compose + EIP + origin DNS
      ecr.ts                  # Repos pahoy-api / pahoy-gateway
      github-oidc.ts          # GitHub OIDC + deploy roles
      image-storage.ts        # S3 privado de media + CORS
      networking.ts           # VPC + subnets
      secrets.ts              # IAM user S3 + SSM SecureStrings
      spa-hosting.ts          # S3 + CloudFront + ACM + Route53 (reutilizable)
    pahoy-infra-stack.ts      # Stack principal
  test/                       # Tests unitarios por construct
```

## Comandos utiles

| Comando | Descripcion |
|---------|-------------|
| `npm run build` | Type-check del proyecto |
| `npm test` | Ejecutar tests unitarios |
| `npx cdk synth` | Generar template CloudFormation |
| `npx cdk deploy` | Desplegar stack |
| `npx cdk diff` | Comparar stack desplegado vs local |
| `npx cdk destroy` | Eliminar stack (solo development) |
