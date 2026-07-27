# PaHoy Infra

Infraestructura AWS para PaHoy, desplegada con AWS CDK (TypeScript).

## Arquitectura

```
                    ┌──────────────────────────────────────────────┐
                    │           pahoy.online (Route 53)            │
                    └───┬──────────────────┬──────────────────┬────┘
                        │                  │                  │
                   A/AAAA alias       A/AAAA alias       A/AAAA alias
                   pahoy.online       app.pahoy.online   api.pahoy.online
                        │                  │                  │
                        ▼                  ▼                  ▼
              ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
              │   CloudFront     │ │   CloudFront     │ │   CloudFront     │
              │   (Landing)      │ │   (SPA App)      │ │   (API)          │
              │   pahoy.online   │ │  app.pahoy.online│ │  api.pahoy.online│
              └────────┬─────────┘ └────────┬─────────┘ └────────┬─────────┘
                       │ OAC                │ OAC                │ HTTP origin
                       ▼                    ▼                    ▼
              ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
              │   S3 Bucket      │ │   S3 Bucket      │ │ Elastic Beanstalk│
              │  (Landing HTML)  │ │  (SPA React)     │ │  (Django API)    │
              │  pahoy-landing-* │ │  pahoy-spa-*     │ │  t4g.micro       │
              └──────────────────┘ └──────────────────┘ └────────┬─────────┘
                                                                 │
                                                                 ▼
                                                        ┌──────────────────┐
                                                        │  RDS PostgreSQL   │
                                                        │  db.t4g.micro     │
                                                        │ (isolated subnet) │
                                                        └──────────────────┘

              ┌──────────────────┐     ┌──────────────────────────────────────┐
              │  GitHub OIDC      │     │  Billing: CloudWatch + Budget + SNS  │
              │  (3 deploy roles) │     └──────────────────────────────────────┘
              └──────────────────┘
```

## Dominios

| Dominio | Servicio | Descripcion |
|---------|----------|-------------|
| `pahoy.online` | CloudFront + S3 | Landing page (HTML/CSS/JS estatico) |
| `app.pahoy.online` | CloudFront + S3 | SPA principal (React/Vue) |
| `api.pahoy.online` | CloudFront + EB | API Django (HTTPS termination via CloudFront) |

## Recursos desplegados

| Recurso | Construct | Descripcion |
|---------|-----------|-------------|
| VPC | `PaHoyNetworkingConstruct` | VPC con 2 AZs, subnets publica e isolada, sin NAT Gateway |
| Base de datos | `PaHoyDatabaseConstruct` | PostgreSQL 18.3 en RDS (db.t4g.micro, 20GB gp3) |
| Elastic Beanstalk | `PaHoyElasticBeanstalkConstruct` | App EB con Python 3.12/Django, single-instance t4g.micro |
| API CloudFront | `PaHoyApiCloudFrontConstruct` | HTTPS termination para api.pahoy.online |
| DNS | `PaHoyDnsConstruct` | Hosted Zone importada (Route53) para pahoy.online |
| SPA Hosting | `PaHoySpaHostingConstruct` | S3 + CloudFront + ACM + Route53 para app.pahoy.online |
| Landing Hosting | `PaHoySpaHostingConstruct` | S3 + CloudFront + ACM + Route53 para pahoy.online |
| Image Storage | `PaHoyImageStorageConstruct` | S3 bucket publico para imagenes del sitio |
| GitHub OIDC | `PaHoyGitHubOidcConstruct` | OIDC Provider + 3 IAM Roles (backend, frontend, landing) |
| Billing | `PaHoyBillingConstruct` | SNS Topic + AWS Budget ($10/mes) + CloudWatch Alarm ($5) |

> **Nota:** Cognito (autenticacion) fue deshabilitado. El construct `PaHoyAuthConstruct` permanece en el codigo para referencia futura.

## Prerequisitos

- Node.js >= 18
- AWS CDK CLI (`npm install -g aws-cdk`)
- Cuenta AWS con credenciales configuradas
- Hosted Zone existente en Route53 para `pahoy.online` (ID: `Z028586932K1LAHMW95VE`)

## Despliegue

```bash
# Instalar dependencias
npm install

# Sintetizar el template
npx cdk synth \
  -c githubOrg=TU_ORG \
  -c githubRepo=TU_REPO \
  -c alertEmail=tu@email.com

# Desplegar
npx cdk deploy \
  -c githubOrg=TU_ORG \
  -c githubRepo=TU_REPO \
  -c alertEmail=tu@email.com

# Produccion
npx cdk deploy \
  -c githubOrg=TU_ORG \
  -c githubRepo=TU_REPO \
  -c alertEmail=tu@email.com \
  -c env=production
```

## Parametros de contexto

| Parametro | Requerido | Default | Descripcion |
|-----------|-----------|---------|-------------|
| `githubOrg` | Si | - | Organizacion o usuario de GitHub |
| `githubRepo` | Si | - | Nombre del repositorio backend |
| `githubBranch` | No | `main` | Branch autorizado para deploy |
| `env` | No | `development` | Ambiente (`development` o `production`) |
| `alertEmail` | Si | - | Email para alertas de billing |
| `ebDomainName` | No | `pahoy-env.eba-tapy5xir.us-east-1.elasticbeanstalk.com` | CNAME del environment EB |
| `spaWebAclArn` | No | *(hardcoded)* | ARN del Web ACL de WAFv2 para la SPA |

## Outputs del Stack

| Output | Descripcion |
|--------|-------------|
| `PaHoyDbSecretName` | Nombre del secret con credenciales de la DB |
| `PaHoyGitHubActionsRoleArn` | IAM Role para deploy backend (EB) |
| `PaHoyGitHubActionsFrontendRoleArn` | IAM Role para deploy frontend (app.pahoy.online) |
| `PaHoyGitHubActionsLandingRoleArn` | IAM Role para deploy landing (pahoy.online) |
| `PaHoyEbApplicationName` | Nombre de la aplicacion EB |
| `PaHoyEbEnvironmentName` | Nombre del environment EB |
| `PaHoyAwsRegion` | Region AWS del stack |
| `PaHoyApiDomainUrl` | Dominio de la API |
| `PaHoySpaUrl` | URL del frontend SPA |
| `PaHoySpaBucketName` | Bucket S3 del frontend SPA |
| `PaHoyCloudFrontDistributionId` | CloudFront distribution ID del SPA |
| `PaHoyLandingUrl` | URL de la landing page |
| `PaHoyLandingBucketName` | Bucket S3 de la landing page |
| `PaHoyLandingCloudFrontDistributionId` | CloudFront distribution ID de la landing |
| `PaHoyImagesBucketName` | Bucket S3 para imagenes |
| `PaHoyImagesBucketUrl` | URL base para imagenes publicas |
| `PaHoyBillingTopicArn` | ARN del SNS Topic de billing |

## GitHub Actions - Configuracion por repositorio

### Backend (`pahoy-backend`) - Deploy a Elastic Beanstalk

```yaml
name: Deploy Backend
on:
  push:
    branches: [main]

permissions:
  id-token: write
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ secrets.AWS_ROLE_ARN }}
          aws-region: us-east-1

      - name: Create deployment package
        run: zip -r deploy.zip . -x '*.git*' '__pycache__/*' '*.pyc' '.env'

      - name: Deploy to EB
        uses: einaregilsson/beanstalk-deploy@v22
        with:
          aws_access_key: ${{ env.AWS_ACCESS_KEY_ID }}
          aws_secret_key: ${{ env.AWS_SECRET_ACCESS_KEY }}
          aws_session_token: ${{ env.AWS_SESSION_TOKEN }}
          application_name: pahoy-app
          environment_name: pahoy-env
          region: us-east-1
          version_label: ${{ github.sha }}
          deployment_package: deploy.zip
```

**Secrets:** `AWS_ROLE_ARN` = output `PaHoyGitHubActionsRoleArn`

### Frontend (`pahoy-front`) - Deploy a app.pahoy.online

```yaml
name: Deploy Frontend
on:
  push:
    branches: [main]

permissions:
  id-token: write
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm

      - run: npm ci
      - run: npm run build

      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ secrets.AWS_ROLE_ARN }}
          aws-region: us-east-1

      - name: Deploy to S3
        run: aws s3 sync dist/ s3://${{ secrets.S3_BUCKET }} --delete

      - name: Invalidate CloudFront
        run: |
          aws cloudfront create-invalidation \
            --distribution-id ${{ secrets.CLOUDFRONT_DISTRIBUTION_ID }} \
            --paths "/*"
```

**Secrets:**
| Secret | Valor (output del stack) |
|--------|--------------------------|
| `AWS_ROLE_ARN` | `PaHoyGitHubActionsFrontendRoleArn` |
| `S3_BUCKET` | `PaHoySpaBucketName` |
| `CLOUDFRONT_DISTRIBUTION_ID` | `PaHoyCloudFrontDistributionId` |

### Landing (`pahoy-landing`) - Deploy a pahoy.online

```yaml
name: Deploy Landing
on:
  push:
    branches: [main]

permissions:
  id-token: write
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ secrets.AWS_ROLE_ARN }}
          aws-region: us-east-1

      - name: Sync to S3
        run: aws s3 sync . s3://${{ secrets.S3_BUCKET }} --delete --exclude ".git/*" --exclude ".github/*"

      - name: Invalidate CloudFront
        run: |
          aws cloudfront create-invalidation \
            --distribution-id ${{ secrets.CLOUDFRONT_DISTRIBUTION_ID }} \
            --paths "/*"
```

**Secrets:**
| Secret | Valor (output del stack) |
|--------|--------------------------|
| `AWS_ROLE_ARN` | `PaHoyGitHubActionsLandingRoleArn` |
| `S3_BUCKET` | `PaHoyLandingBucketName` |
| `CLOUDFRONT_DISTRIBUTION_ID` | `PaHoyLandingCloudFrontDistributionId` |

## Consideraciones de Free Tier

| Recurso | Limite gratuito | Expira |
|---------|----------------|--------|
| CloudFront | 1 TB transfer + 10M requests/mes | Nunca |
| S3 | 5 GB + 20,000 GET + 2,000 PUT | 12 meses |
| ACM | Certificados gratuitos con CloudFront | Nunca |
| RDS | db.t4g.micro 750 hrs/mes + 20GB | 12 meses |
| EC2/EB | t4g.micro 750 hrs/mes | 12 meses |
| VPC | Sin NAT Gateway (ahorro ~$32/mes) | N/A |
| IAM/OIDC | Sin costo | Nunca |
| Route 53 | $0.50/mes por hosted zone | Sin free tier |
| Secrets Manager | $0.40/secret/mes | 30 dias trial |
| CloudWatch | 10 alarmas gratuitas | Nunca |
| Budgets | 2 gratuitos | Nunca |

**Costo mensual dentro de Free Tier: ~$0.90** (Route 53 + Secrets Manager)

## Estructura del proyecto

```
pahoy-infra/
  bin/                        # Entry point del CDK App
  lib/
    constructs/
      api-cloudfront.ts       # CloudFront para api.pahoy.online
      auth.ts                 # Cognito (DESHABILITADO)
      billing.ts              # Billing monitoring
      database.ts             # RDS PostgreSQL
      dns.ts                  # Route53 Hosted Zone
      elastic-beanstalk.ts    # EB App + Environment
      github-oidc.ts          # GitHub OIDC + 3 Deploy Roles
      image-storage.ts        # S3 bucket para imagenes
      networking.ts           # VPC + subnets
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
