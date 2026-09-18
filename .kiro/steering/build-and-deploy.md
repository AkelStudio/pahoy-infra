# Build, Test y Deploy - PaHoy Infra

## Comandos Principales

### Build (type-check)

```bash
npm run build
```

Ejecuta `tsc` para verificar tipos. No emite archivos JS (`noEmit: true` en tsconfig).

### Tests

```bash
npm test
```

Ejecuta Jest con SWC como transformer. Los tests validan la estructura del template CloudFormation generado.

> Los tests del stack completo leen `docker/docker-compose.aws.yml` y `docker/nginx.conf`
> en tiempo de synth (`fs.readFileSync`). Esos archivos deben existir.

### Sintetizar template

```bash
npx cdk synth -c githubOrg=<ORG> -c githubRepo=<REPO> -c alertEmail=<EMAIL>
```

Genera el template CloudFormation en `cdk.out/`. Util para verificar cambios antes de desplegar.

### Deploy

```bash
npx cdk deploy -c githubOrg=<ORG> -c githubRepo=<REPO> -c alertEmail=<EMAIL>
```

Despliega el stack a la cuenta AWS configurada.

### Diff / Destroy

```bash
npx cdk diff -c githubOrg=<ORG> -c githubRepo=<REPO> -c alertEmail=<EMAIL>
npx cdk destroy -c githubOrg=<ORG> -c githubRepo=<REPO> -c alertEmail=<EMAIL>
```

## Parametros Requeridos para CDK

Todos los comandos `cdk` necesitan al menos:

```bash
-c githubOrg=<ORG>
-c githubRepo=<REPO>
-c alertEmail=<EMAIL>
```

Opcionales:

```bash
-c env=production          # default: development
-c githubBranch=develop    # default: main
```

Alternativamente se pueden usar variables de entorno: `GITHUB_ORG`, `GITHUB_REPO`,
`GITHUB_BRANCH`, `ALERT_EMAIL`.

## Flujo de Verificacion Antes de un PR

1. `npm run build` — Verificar que no hay errores de tipos
2. `npm test` — Verificar que todos los tests pasan
3. `npx cdk synth -c githubOrg=test -c githubRepo=test -c alertEmail=test@example.com` — Verificar que sintetiza

## Output del Build

- `cdk.out/` contiene los templates CloudFormation generados y assets
- El directorio `cdk.out/` esta en `.gitignore` y no se commitea
- No se generan archivos `.js` del build de TypeScript (noEmit)

## Prerequisitos del Entorno

- Node.js >= 18
- AWS CDK CLI: `npm install -g aws-cdk` (o usar `npx cdk`)
- Credenciales AWS configuradas (`aws configure` o variables de entorno)
- Hosted Zone existente para `pahoy.online` (ID: `Z028586932K1LAHMW95VE`)

## CI/CD

El deploy se realiza desde GitHub Actions usando OIDC (sin credenciales estaticas). El
propio stack crea el OIDC provider y los roles.

### Backend (`pahoy-backend`)

1. Asume el role via OIDC.
2. Construye las imagenes `infra/Dockerfile.api` y `infra/Dockerfile.gateway` (amd64 nativo).
3. `docker push` a los repos ECR `pahoy-api` / `pahoy-gateway` (tag `latest`).
4. `aws ssm send-command` al host: `cd /opt/pahoy && docker compose pull && docker compose up -d --remove-orphans`.

Secrets: `AWS_ROLE_ARN`, `AWS_REGION`, `PAHOY_API_ECR_URI`, `PAHOY_GATEWAY_ECR_URI`, `PAHOY_INSTANCE_ID`.

### Frontend (`pahoy-front`)

1. `npm ci && npm run build` con `VITE_API_URL` y `VITE_SOCKET_URL` (ambos
   `https://api.pahoy.online`) y `VITE_API_PREFIX=/v1`.
2. `aws s3 sync dist/` + invalidacion de CloudFront.

### Landing (`pahoy-landing`)

Sin cambios: `aws s3 sync` + invalidacion de CloudFront.
