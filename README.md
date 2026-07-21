# PaHoy Infra

Infraestructura AWS para PaHoy, desplegada con AWS CDK (TypeScript).

## Arquitectura

El stack despliega los siguientes recursos:

| Recurso | Construct | Descripcion |
|---------|-----------|-------------|
| VPC | `PaHoyNetworkingConstruct` | VPC con 1 AZ, subnets publica e isolada, sin NAT Gateway |
| Base de datos | `PaHoyDatabaseConstruct` | PostgreSQL 18.3 en RDS (db.t4g.micro, 20GB gp3) |
| Autenticacion | `PaHoyAuthConstruct` | Cognito User Pool con Google como Social Provider nativo |

## Prerequisitos

- Node.js >= 18
- AWS CDK CLI (`npm install -g aws-cdk`)
- Cuenta AWS con credenciales configuradas
- Un secret en AWS Secrets Manager llamado `PaHoyGoogleOAuthSecret` con el client secret de Google OAuth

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

## Despliegue

```bash
# Instalar dependencias
npm install

# Sintetizar el template (verificar antes de desplegar)
npx cdk synth --context googleClientId=TU_GOOGLE_CLIENT_ID

# Desplegar
npx cdk deploy --context googleClientId=TU_GOOGLE_CLIENT_ID

# Para produccion
npx cdk deploy --context googleClientId=TU_GOOGLE_CLIENT_ID --context env=production
```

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

**Nota**: AWS Secrets Manager cobra $0.40/secret/mes despues del periodo de prueba de 30 dias. El proyecto usa 2 secrets (credenciales DB + Google OAuth).

## Outputs del Stack

| Output | Descripcion |
|--------|-------------|
| `PaHoyDbSecretName` | Nombre del secret con las credenciales de la base de datos |
| `PaHoyUserPoolId` | ID del User Pool de Cognito |
| `PaHoyUserPoolClientId` | ID del App Client de Cognito |
| `PaHoyLoginDomainUrl` | Dominio de login de Cognito |

## Estructura del proyecto

```
pahoy-infra/
  bin/              # Entry point del CDK App
  lib/
    constructs/
      auth.ts       # Cognito + Google Social Provider
      database.ts   # RDS PostgreSQL
      networking.ts # VPC, subnets
    pahoy-infra-stack.ts  # Stack principal
  test/             # Tests unitarios
```
