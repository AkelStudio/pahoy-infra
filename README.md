# PaHoy Infra

Infraestructura AWS para PaHoy, desplegada con AWS CDK (TypeScript).

## Arquitectura

El stack despliega los siguientes recursos:

| Recurso | Construct | Descripcion |
|---------|-----------|-------------|
| VPC | `PaHoyNetworkingConstruct` | VPC con 1 AZ, subnets publica e isolada, sin NAT Gateway |
| Base de datos | `PaHoyDatabaseConstruct` | PostgreSQL 18.3 en RDS (db.t4g.micro, 20GB gp3) |
| Autenticacion | `PaHoyAuthConstruct` | Cognito User Pool con Google como Social Provider nativo |
| Elastic Beanstalk | `PaHoyElasticBeanstalkConstruct` | App EB con Python 3.12/Django, single-instance t3.micro en subnet publica |
| GitHub OIDC | `PaHoyGitHubOidcConstruct` | OIDC Provider + IAM Role para deploys desde GitHub Actions sin credenciales estaticas |
| DNS | `PaHoyDnsConstruct` | Registro CNAME `api.pahoy.online` → endpoint Elastic Beanstalk, Hosted Zone importada (Route53) |
| Amplify SPA | `PaHoyAmplifyConstruct` | Hosting SPA con CI/CD desde GitHub, dominio custom via Route53, SSL automatico |
| Billing Monitoring | `PaHoyBillingConstruct` | SNS Topic + AWS Budget ($10/mes forecast 80%) + CloudWatch Billing Alarm ($5 threshold) |

## Prerequisitos

- Node.js >= 18
- AWS CDK CLI (`npm install -g aws-cdk`)
- Cuenta AWS con credenciales configuradas
- Un secret en AWS Secrets Manager llamado `PaHoyGoogleOAuthSecret` con el client secret de Google OAuth
- Un secret en AWS Secrets Manager llamado `PaHoyGitHubToken` con un GitHub personal access token (para Amplify SPA)
- Repositorio de GitHub configurado (org/repo) para deployments via GitHub Actions
- Una Hosted Zone existente en Route53 para `pahoy.online` (ID: `Z028586932K1LAHMW95VE`)

## Configuracion de Google OAuth

1. Crear un proyecto en [Google Cloud Console](https://console.cloud.google.com/)
2. Configurar la pantalla de consentimiento OAuth
3. Crear credenciales OAuth 2.0 (Web Application)
4. Agregar como Authorized redirect URI: `https://pahoy-auth-login.auth.<region>.amazoncognito.com/oauth2/idpresponse`
5. Guardar el Client Secret en Secrets Manager:

```bash
aws secretsmanager create-secret \
  --name PaHoyGoogleOAuthSecret \
  --secret-string "TU_GOOGLE_CLIENT_SECRET"
```

## Amplify SPA Integration

El construct `PaHoyAmplifyConstruct` despliega una Single Page Application (SPA) usando AWS Amplify Hosting, conectada a un repositorio GitHub con CI/CD automatico y dominio custom via Route 53.

### Deployment de la SPA

El flujo de deployment es automatico:

1. Un developer hace push al branch configurado (default: `main` para produccion, `develop` para desarrollo)
2. GitHub webhook notifica a Amplify
3. Amplify clona el repositorio, ejecuta el build, y despliega los assets estaticos
4. La SPA queda disponible en el dominio configurado (e.g., `pahoy.online` o `dev.pahoy.online`)

### Prerequisitos para Amplify

1. **GitHub Token en Secrets Manager**: Crear un secret con un GitHub personal access token:

```bash
aws secretsmanager create-secret \
  --name PaHoyGitHubToken \
  --secret-string "ghp_TU_GITHUB_PERSONAL_ACCESS_TOKEN"
```

El token requiere los siguientes permisos:
- Repository read access (contents)
- Webhook create/manage permissions

2. **Repositorio SPA en GitHub**: El repositorio debe contener una SPA con un `package.json` que tenga los scripts `build` e instalacion via `npm ci`.

### Configuracion de Dominio

El construct soporta dos modos de dominio:

| Modo | Dominio resultante | Configuracion |
|------|-------------------|---------------|
| Root domain (produccion) | `pahoy.online` | `subdomain: undefined`, `environment: 'production'` |
| Subdomain (desarrollo) | `dev.pahoy.online` | `subdomain: 'dev'` o `environment: 'development'` |
| Subdomain custom | `app.pahoy.online` | `subdomain: 'app'` |

**Comportamiento por defecto segun entorno:**

- `production`: Branch `main`, root domain (`pahoy.online`), sin auto-branch-deletion
- `development`: Branch `develop`, subdomain `dev` (`dev.pahoy.online`), con auto-branch-deletion

**DNS Records creados automaticamente:**

| Tipo dominio | Records Route 53 | Notas |
|-------------|-----------------|-------|
| Root domain | A + AAAA (alias) | CNAME no permitido en zone apex (RFC 1034) |
| Subdomain | CNAME | Apunta al distribution URL de Amplify |

El certificado SSL/TLS se provisiona automaticamente via ACM. La verificacion de dominio se realiza automaticamente usando la Hosted Zone de Route 53.

### SPA Frameworks Soportados

El construct incluye build specifications optimizadas para frameworks comunes:

| Framework | Propiedad `framework` | Comando de build | Directorio de artifacts |
|-----------|----------------------|-----------------|------------------------|
| React | `'react'` | `npm run build` | `build/` |
| Vue | `'vue'` | `npm run build` | `dist/` |
| Angular | `'angular'` | `npm run build -- --configuration production` | `dist/` |
| Generico | `'generic'` | `npm run build` | `dist/` |

Usa `'generic'` para frameworks no listados (Svelte, Solid, Preact, etc.).

#### Configuracion `amplify.yml` por framework

**React:**
```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build
  artifacts:
    baseDirectory: build
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
```

**Vue:**
```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build
  artifacts:
    baseDirectory: dist
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
```

**Angular:**
```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build -- --configuration production
  artifacts:
    baseDirectory: dist
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
```

#### Rewrites para SPA Routing

El construct configura automaticamente las siguientes reglas de rewrite para soportar client-side routing:

1. **Rewrite principal**: Todas las rutas que no corresponden a archivos estaticos se redirigen a `/index.html`
2. **404 handling**: Rutas no encontradas se sirven como `/index.html` para que el router del SPA maneje el error
3. **Extensiones excluidas del rewrite**: `.css`, `.gif`, `.ico`, `.jpg`, `.js`, `.png`, `.txt`, `.svg`, `.woff`, `.woff2`, `.ttf`, `.map`, `.json`

**Hash-based routing** (e.g., `/#/dashboard`) funciona sin configuracion adicional ya que el hash fragment nunca se envia al servidor.

### Variables de Entorno

El construct inyecta automaticamente las siguientes variables de entorno en el build de Amplify:

| Variable | Valor | Requerida | Fuente |
|----------|-------|-----------|--------|
| `REACT_APP_API_URL` | `https://api.pahoy.online` | Si | `apiEndpoint` prop (default) |
| `AWS_REGION` | Region del stack (e.g., `us-east-1`) | Si | CDK stack region |
| `ENVIRONMENT` | `production` o `development` | Si | `environment` prop |
| `REACT_APP_COGNITO_USER_POOL_ID` | ID del User Pool | No | `cognitoUserPoolId` prop |
| `REACT_APP_COGNITO_CLIENT_ID` | ID del App Client | No | `cognitoClientId` prop |

Variables adicionales pueden pasarse via la propiedad `environmentVariables` del construct. Las variables custom tienen precedencia sobre las defaults.

### Monitoreo

- **Build failures**: Notificaciones automaticas via EventBridge + SNS cuando un build falla
- **Email alerts**: Si se configura `alertEmail`, se reciben notificaciones de fallos por email
- **Security headers**: HSTS, X-Content-Type-Options, X-Frame-Options configurados automaticamente
- **Cache headers**: Optimizados para SPAs (HTML sin cache, assets estaticos con cache largo)

## Configuracion de GitHub Actions

Este stack crea un IAM OIDC Provider y un Role que permite a GitHub Actions hacer deploy a Elastic Beanstalk sin credenciales estaticas.

### Uso en el repositorio de la app

En tu repositorio de Django, configura el workflow asi:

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
          role-to-assume: ${{ secrets.AWS_ROLE_ARN }}  # Output PaHoyGitHubActionsRoleArn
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

### Variables requeridas en GitHub

Configura estos secrets en tu repositorio de la app (Settings > Secrets and variables > Actions):

| Secret | Valor | Descripcion |
|--------|-------|-------------|
| `AWS_ROLE_ARN` | Output `PaHoyGitHubActionsRoleArn` del stack | ARN del role que GitHub asume via OIDC |

## Despliegue

```bash
# Instalar dependencias
npm install

# Sintetizar el template (verificar antes de desplegar)
npx cdk synth -c googleClientId=TU_GOOGLE_CLIENT_ID -c githubOrg=TU_ORG -c githubRepo=TU_REPO

# Desplegar
npx cdk deploy -c googleClientId=TU_GOOGLE_CLIENT_ID -c githubOrg=TU_ORG -c githubRepo=TU_REPO -c alertEmail=tu@email.com

# Para produccion
npx cdk deploy -c googleClientId=TU_GOOGLE_CLIENT_ID -c githubOrg=TU_ORG -c githubRepo=TU_REPO -c alertEmail=tu@email.com -c env=production

# Branch diferente a main
npx cdk deploy -c googleClientId=TU_GOOGLE_CLIENT_ID -c githubOrg=TU_ORG -c githubRepo=TU_REPO -c alertEmail=tu@email.com -c githubBranch=develop
```

## Parametros de contexto

| Parametro | Requerido | Default | Descripcion |
|-----------|-----------|---------|-------------|
| `googleClientId` | Si | - | Client ID de Google OAuth |
| `githubOrg` | Si | - | Organizacion o usuario de GitHub |
| `githubRepo` | Si | - | Nombre del repositorio que hara deploy |
| `githubBranch` | No | `main` | Branch autorizado para deploy |
| `env` | No | `development` | Ambiente (`development` o `production`) |
| `alertEmail` | Si | - | Email para recibir alertas de billing |

Tambien se pueden pasar como variables de entorno: `GOOGLE_CLIENT_ID`, `GITHUB_ORG`, `GITHUB_REPO`, `GITHUB_BRANCH`, `ALERT_EMAIL`.

## Comandos utiles

| Comando | Descripcion |
|---------|-------------|
| `npm run build` | Type-check del proyecto |
| `npm run test` | Ejecutar tests unitarios |
| `npx cdk synth` | Generar template CloudFormation |
| `npx cdk deploy` | Desplegar stack |
| `npx cdk diff` | Comparar stack desplegado vs estado actual |
| `npx cdk destroy` | Eliminar stack (solo en development) |

## Consideraciones de Free Tier

Este proyecto esta optimizado para mantenerse dentro del free tier de AWS:

- **Cognito**: Google configurado como Social Identity Provider nativo (no OIDC generico), lo que otorga hasta 10,000 MAUs mensuales gratuitos en los planes Lite/Essentials.
- **RDS**: Instancia `db.t4g.micro` (Graviton) con 750 horas/mes gratuitas y 20GB de storage incluidos en el free tier.
- **VPC**: Sin NAT Gateways (que no tienen free tier y cuestan ~$32/mes cada uno).
- **Networking**: Una sola AZ para minimizar recursos.
- **Storage**: gp3 ofrece mejor rendimiento base (3,000 IOPS) al mismo precio que gp2.
- **Elastic Beanstalk**: El servicio en si es gratis. La instancia EC2 `t3.micro` tiene 750 hrs/mes gratuitas (12 meses).
- **Amplify Hosting**: Free tier incluye 1000 minutos de build/mes, 15GB de serving/mes, y 5GB de storage. Suficiente para una SPA tipica con deploys frecuentes.
- **IAM/OIDC**: Sin costo.
- **Route53**: La Hosted Zone ya existe. Los registros CNAME no tienen costo adicional significativo (solo $0.50/zona hospedada/mes, ya pagado).
- **CloudWatch Alarms**: 1 billing alarm de 10 gratuitas disponibles.
- **AWS Budgets**: 1 budget CDK + 1 manual = 2 total (maximo gratuito: 62 budget-days/mes). Un 3er budget costaria $0.02/dia.
- **SNS**: Email notifications incluidas en las 1000 gratuitas/mes.

**Nota**: AWS Secrets Manager cobra $0.40/secret/mes despues del periodo de prueba de 30 dias. El proyecto usa 3 secrets (credenciales DB + Google OAuth + GitHub Token para Amplify).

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
| `PaHoySpaUrl` | URL del frontend SPA (e.g., https://pahoy.online) |
| `PaHoyAmplifyAppId` | Amplify App ID para referencia en otros sistemas |
| `PaHoyAmplifyDomainStatus` | Nombre del dominio custom de Amplify |
| `PaHoyBillingTopicArn` | ARN del SNS Topic de alertas de billing |

## Estructura del proyecto

```
pahoy-infra/
  bin/              # Entry point del CDK App
  lib/
    constructs/
      amplify.ts          # Amplify Hosting SPA + custom domain + CI/CD
      auth.ts             # Cognito + Google Social Provider
      database.ts         # RDS PostgreSQL
      dns.ts              # Route53 CNAME api.pahoy.online
      elastic-beanstalk.ts # EB App, Environment, IAM roles
      github-oidc.ts      # GitHub OIDC Provider + Deploy Role
      billing.ts          # Billing monitoring (SNS + Budget + Alarm)
      networking.ts       # VPC, subnets
    pahoy-infra-stack.ts  # Stack principal
  test/             # Tests unitarios
```
