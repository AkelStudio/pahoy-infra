# PaHoy Infra

Infraestructura AWS para PaHoy, desplegada con AWS CDK (TypeScript).

## Arquitectura

```
                    ┌─────────────────────────────────────┐
                    │          pahoy.online (Route 53)     │
                    └──────┬────────────────────┬─────────┘
                           │                    │
                    A/AAAA alias            CNAME record
                           │                    │
                           ▼                    ▼
              ┌────────────────────┐   ┌──────────────────┐
              │    CloudFront      │   │ Elastic Beanstalk │
              │  (HTTPS, HTTP/2+3) │   │  (Python API)     │
              │  pahoy.online      │   │  api.pahoy.online │
              └────────┬───────────┘   └────────┬─────────┘
                       │ OAC                    │
                       ▼                        │ t3.micro EC2
              ┌────────────────────┐            │
              │   S3 Bucket        │            ▼
              │  (SPA static files)│   ┌──────────────────┐
              │  Private + OAC     │   │   RDS PostgreSQL  │
              └────────────────────┘   │  db.t4g.micro     │
                                       │  (isolated subnet)│
                                       └──────────────────┘

              ┌────────────────────┐   ┌──────────────────┐
              │  Cognito User Pool │   │  GitHub OIDC      │
              │  + Google IdP      │   │  (CI/CD deploy)   │
              └────────────────────┘   └──────────────────┘

              ┌─────────────────────────────────────────────┐
              │  Billing: CloudWatch Alarm + Budget + SNS    │
              └─────────────────────────────────────────────┘
```

El stack despliega los siguientes recursos:

| Recurso | Construct | Descripcion |
|---------|-----------|-------------|
| VPC | `PaHoyNetworkingConstruct` | VPC con 2 AZs, subnets publica e isolada, sin NAT Gateway |
| Base de datos | `PaHoyDatabaseConstruct` | PostgreSQL 18.3 en RDS (db.t4g.micro, 20GB gp3) |
| Autenticacion | `PaHoyAuthConstruct` | Cognito User Pool con Google como Social Provider nativo |
| Elastic Beanstalk | `PaHoyElasticBeanstalkConstruct` | App EB con Python 3.12/Django, single-instance t3.micro en subnet publica |
| GitHub OIDC | `PaHoyGitHubOidcConstruct` | OIDC Provider + IAM Role para deploys desde GitHub Actions sin credenciales estaticas |
| DNS | `PaHoyDnsConstruct` | Registro CNAME `api.pahoy.online` → endpoint Elastic Beanstalk, Hosted Zone importada (Route53) |
| SPA Hosting | `PaHoySpaHostingConstruct` | S3 bucket (privado, OAC) + CloudFront + ACM certificate + Route 53 A/AAAA records |
| Billing Monitoring | `PaHoyBillingConstruct` | SNS Topic + AWS Budget ($10/mes forecast 80%) + CloudWatch Billing Alarm ($5 threshold) |

## Prerequisitos

- Node.js >= 18
- AWS CDK CLI (`npm install -g aws-cdk`)
- Cuenta AWS con credenciales configuradas
- Un secret en AWS Secrets Manager llamado `PaHoyGoogleOAuthSecret` con el client secret de Google OAuth
- Repositorio de GitHub configurado (org/repo) para deployments via GitHub Actions
- Una Hosted Zone existente en Route53 para `pahoy.online` (ID: `Z028586932K1LAHMW95VE`)

## Configuracion de Google OAuth

1. Crear un proyecto en [Google Cloud Console](https://console.cloud.google.com/)
2. Configurar la pantalla de consentimiento OAuth
3. Crear credenciales OAuth 2.0 (Web Application)
4. Agregar como Authorized redirect URI: `https://pahoy-auth-login.auth.us-east-1.amazoncognito.com/oauth2/idpresponse`
5. Guardar el Client Secret en Secrets Manager:

```bash
aws secretsmanager create-secret \
  --name PaHoyGoogleOAuthSecret \
  --secret-string "TU_GOOGLE_CLIENT_SECRET"
```

## SPA Hosting (S3 + CloudFront)

El construct `PaHoySpaHostingConstruct` sirve la Single Page Application desde S3 via CloudFront con:

- **S3 bucket privado** — sin acceso publico, solo CloudFront via Origin Access Control (OAC)
- **CloudFront** — HTTPS obligatorio, HTTP/2+3, TLS 1.2+, security headers
- **ACM certificate** — SSL/TLS gratuito para `pahoy.online`, validacion DNS automatica
- **SPA routing** — errores 403/404 retornan `/index.html` para que el router client-side maneje las rutas
- **Route 53** — registros A + AAAA (alias) apuntando a CloudFront

### Deploy del frontend

El deploy es manual o desde CI/CD (no requiere GitHub token ni deploy keys):

```bash
# Build del SPA
cd pahoy-front && npm run build

# Sync a S3
aws s3 sync dist/ s3://BUCKET_NAME --delete

# Invalidar cache de CloudFront
aws cloudfront create-invalidation \
  --distribution-id DISTRIBUTION_ID \
  --paths "/*"
```

Los valores de `BUCKET_NAME` y `DISTRIBUTION_ID` se obtienen de los outputs del stack:
- `PaHoySpaBucketName`
- `PaHoyCloudFrontDistributionId`

### GitHub Actions workflow para el frontend

```yaml
# .github/workflows/deploy-frontend.yml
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

### Free Tier de CloudFront (siempre gratis)

| Recurso | Limite gratuito | Notas |
|---------|----------------|-------|
| Data transfer out | 1 TB/mes | **No expira** |
| HTTP/HTTPS requests | 10,000,000/mes | **No expira** |
| CloudFront invalidations | 1,000 paths/mes | Usar `/*` = 1 path por deploy |

## Configuracion de GitHub Actions (Backend)

El stack crea un IAM OIDC Provider y un Role que permite a GitHub Actions hacer deploy a Elastic Beanstalk sin credenciales estaticas.

### Uso en el repositorio del backend

```yaml
# .github/workflows/deploy.yml
name: Deploy to Elastic Beanstalk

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

### Secrets requeridos en GitHub

| Secret | Valor | Descripcion |
|--------|-------|-------------|
| `AWS_ROLE_ARN` | Output `PaHoyGitHubActionsRoleArn` | ARN del role para GitHub OIDC |
| `S3_BUCKET` | Output `PaHoySpaBucketName` | Bucket S3 del frontend |
| `CLOUDFRONT_DISTRIBUTION_ID` | Output `PaHoyCloudFrontDistributionId` | Distribution ID para invalidaciones |

## Despliegue

```bash
# Instalar dependencias
npm install

# Sintetizar el template
npx cdk synth \
  -c googleClientId=TU_GOOGLE_CLIENT_ID \
  -c githubOrg=TU_ORG \
  -c githubRepo=TU_REPO \
  -c alertEmail=tu@email.com

# Desplegar
npx cdk deploy --require-approval never \
  -c googleClientId=TU_GOOGLE_CLIENT_ID \
  -c githubOrg=TU_ORG \
  -c githubRepo=TU_REPO \
  -c alertEmail=tu@email.com

# Produccion
npx cdk deploy --require-approval never \
  -c googleClientId=TU_GOOGLE_CLIENT_ID \
  -c githubOrg=TU_ORG \
  -c githubRepo=TU_REPO \
  -c alertEmail=tu@email.com \
  -c env=production
```

## Parametros de contexto

| Parametro | Requerido | Default | Descripcion |
|-----------|-----------|---------|-------------|
| `googleClientId` | Si | - | Client ID de Google OAuth |
| `githubOrg` | Si | - | Organizacion o usuario de GitHub |
| `githubRepo` | Si | - | Nombre del repositorio backend (EB deploy) |
| `githubBranch` | No | `main` | Branch autorizado para deploy |
| `env` | No | `development` | Ambiente (`development` o `production`) |
| `alertEmail` | Si | - | Email para recibir alertas de billing |

Tambien se pueden pasar como variables de entorno: `GOOGLE_CLIENT_ID`, `GITHUB_ORG`, `GITHUB_REPO`, `GITHUB_BRANCH`, `ALERT_EMAIL`.

## Outputs del Stack

| Output | Descripcion |
|--------|-------------|
| `PaHoyDbSecretName` | Nombre del secret con las credenciales de la base de datos |
| `PaHoyUserPoolId` | ID del User Pool de Cognito |
| `PaHoyUserPoolClientId` | ID del App Client de Cognito |
| `PaHoyLoginDomainUrl` | Dominio de login de Cognito |
| `PaHoyGitHubActionsRoleArn` | ARN del IAM Role para GitHub Actions |
| `PaHoyEbApplicationName` | Nombre de la aplicacion Elastic Beanstalk |
| `PaHoyEbEnvironmentName` | Nombre del environment Elastic Beanstalk |
| `PaHoyAwsRegion` | Region AWS donde esta desplegado el stack |
| `PaHoyApiDomainUrl` | Dominio de la API (api.pahoy.online) |
| `PaHoySpaUrl` | URL del frontend SPA (https://pahoy.online) |
| `PaHoySpaBucketName` | Nombre del bucket S3 para deploy del frontend |
| `PaHoyCloudFrontDistributionId` | ID de la distribucion CloudFront |
| `PaHoyBillingTopicArn` | ARN del SNS Topic de alertas de billing |

## Consideraciones de Free Tier

Este proyecto esta optimizado para mantenerse dentro del free tier de AWS:

- **CloudFront**: 1 TB transfer/mes + 10M requests/mes **siempre gratis** (no expira)
- **S3**: 5 GB storage + 20,000 GET + 2,000 PUT gratis (12 meses)
- **ACM**: Certificados gratuitos cuando se usan con CloudFront
- **Cognito**: Google configurado como Social Provider nativo, 10,000 MAUs gratuitos (tier Lite)
- **RDS**: Instancia `db.t4g.micro` con 750 horas/mes gratuitas + 20GB storage (12 meses)
- **EC2/EB**: Instancia `t3.micro` con 750 hrs/mes gratuitas (12 meses). El servicio EB es gratis.
- **VPC**: Sin NAT Gateways (que cuestan ~$32/mes). Subnets isoladas para RDS.
- **IAM/OIDC**: Sin costo
- **Route 53**: $0.50/mes por hosted zone (sin free tier)
- **Secrets Manager**: $0.40/secret/mes despues del trial de 30 dias. El proyecto usa 2 secrets.
- **CloudWatch Alarms**: 1 de 10 gratuitas
- **AWS Budgets**: 2 de 2 gratuitos (1 CDK + 1 manual)
- **SNS Email**: Incluido en las 1,000 notificaciones gratuitas/mes

**Costo mensual dentro de Free Tier: ~$1.30** (Route 53 + Secrets Manager)
**Costo mensual post-Free-Tier (mes 13+): ~$24** (CloudFront sigue gratis)

## Comandos utiles

| Comando | Descripcion |
|---------|-------------|
| `npm run build` | Type-check del proyecto |
| `npm run test` | Ejecutar tests unitarios |
| `npx cdk synth` | Generar template CloudFormation |
| `npx cdk deploy` | Desplegar stack |
| `npx cdk diff` | Comparar stack desplegado vs estado actual |
| `npx cdk destroy` | Eliminar stack |

## Estructura del proyecto

```
pahoy-infra/
  bin/              # Entry point del CDK App
  lib/
    constructs/
      auth.ts             # Cognito + Google Social Provider
      billing.ts          # Billing monitoring (SNS + Budget + Alarm)
      database.ts         # RDS PostgreSQL
      dns.ts              # Route53 CNAME api.pahoy.online
      elastic-beanstalk.ts # EB App, Environment, IAM roles
      github-oidc.ts      # GitHub OIDC Provider + Deploy Role
      networking.ts       # VPC, subnets
      spa-hosting.ts      # S3 + CloudFront + ACM + Route53
    pahoy-infra-stack.ts  # Stack principal
  test/             # Tests unitarios
```
