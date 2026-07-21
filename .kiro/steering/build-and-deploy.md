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

### Sintetizar template

```bash
npx cdk synth -c googleClientId=<ID> -c githubOrg=<ORG> -c githubRepo=<REPO>
```

Genera el template CloudFormation en `cdk.out/`. Util para verificar cambios antes de desplegar.

### Deploy

```bash
npx cdk deploy -c googleClientId=<ID> -c githubOrg=<ORG> -c githubRepo=<REPO>
```

Despliega el stack a la cuenta AWS configurada.

### Diff

```bash
npx cdk diff -c googleClientId=<ID> -c githubOrg=<ORG> -c githubRepo=<REPO>
```

Muestra diferencias entre el stack desplegado y el estado local.

### Destroy (solo development)

```bash
npx cdk destroy -c googleClientId=<ID> -c githubOrg=<ORG> -c githubRepo=<REPO>
```

## Parametros Requeridos para CDK

Todos los comandos `cdk` necesitan al menos estos parametros de contexto:

```bash
-c googleClientId=<GOOGLE_CLIENT_ID>
-c githubOrg=<GITHUB_ORG>
-c githubRepo=<GITHUB_REPO>
```

Opcionales:

```bash
-c env=production          # default: development
-c githubBranch=develop    # default: main
```

Alternativamente se pueden usar variables de entorno: `GOOGLE_CLIENT_ID`, `GITHUB_ORG`, `GITHUB_REPO`, `GITHUB_BRANCH`.

## Flujo de Verificacion Antes de un PR

1. `npm run build` — Verificar que no hay errores de tipos
2. `npm test` — Verificar que todos los tests pasan
3. `npx cdk synth -c googleClientId=test -c githubOrg=test -c githubRepo=test` — Verificar que sintetiza correctamente

## Output del Build

- `cdk.out/` contiene los templates CloudFormation generados y assets
- El directorio `cdk.out/` esta en `.gitignore` y no se commitea
- No se generan archivos `.js` del build de TypeScript (noEmit)

## Prerequisitos del Entorno

- Node.js >= 18
- AWS CDK CLI: `npm install -g aws-cdk` (o usar `npx cdk`)
- Credenciales AWS configuradas (`aws configure` o variables de entorno)
- Secret `PaHoyGoogleOAuthSecret` creado en Secrets Manager antes del primer deploy

## CI/CD

El deploy a produccion se realiza desde GitHub Actions usando OIDC (sin credenciales estaticas). El propio stack crea el OIDC provider y el IAM role necesarios via `PaHoyGitHubOidcConstruct`.

El workflow de GitHub Actions:
1. Asume el role via OIDC (`aws-actions/configure-aws-credentials`)
2. Empaqueta la app Django
3. Despliega a Elastic Beanstalk via `einaregilsson/beanstalk-deploy`
