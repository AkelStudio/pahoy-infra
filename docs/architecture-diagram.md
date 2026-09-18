# PaHoy — Diagrama de Infraestructura AWS (dev)

Solo development: un host EC2 único con Docker Compose, sin NAT Gateway, sin ALB y sin
ElastiCache. El backend es Node.js 24 + TypeScript (ADR 0005).

```mermaid
graph TB
    User([👤 Usuario / Cliente])

    subgraph Route53["Route 53 — pahoy.online"]
        DNS_LANDING["pahoy.online"]
        DNS_SPA["app.pahoy.online"]
        DNS_API["api.pahoy.online"]
        DNS_ORIGIN["origin.pahoy.online"]
    end

    subgraph Frontend["Hosting estático"]
        CFL["CloudFront (landing)<br/>HTTPS · OAC"]
        S3L["S3 landing (privado)"]
        CFS["CloudFront (SPA)<br/>HTTPS · OAC · SPA routing"]
        S3S["S3 SPA (privado)"]
    end

    subgraph Backend["Backend — EC2 + Docker Compose (t3.micro AL2023)"]
        CFA["CloudFront (API)<br/>sin cache · ALL_VIEWER · HTTP origin :80"]
        EIP["Elastic IP"]
        subgraph Compose["docker compose"]
            NGINX["nginx :80<br/>/v1 → api · /socket.io → gateway"]
            API["api :4000 (imagen ECR)"]
            GW["gateway :4001 (imagen ECR)"]
            REDIS["redis:7-alpine (efímero)"]
            ONESHOT["db-extensions / migrate / db-index"]
        end
    end

    subgraph Data["Datos y almacenamiento"]
        RDS["RDS PostgreSQL 18.3 + PostGIS<br/>subnets privado-aisladas"]
        MEDIA["S3 media (privado)<br/>presigned PUT / 302 GET"]
    end

    subgraph CI["CI/CD — GitHub OIDC (sin credenciales estáticas)"]
        ECR["ECR: pahoy-api / pahoy-gateway"]
        SSM["SSM SecureStrings /pahoy/dev/*"]
        OIDC["IAM OIDC Provider"]
        BackRole["Backend role<br/>ECR push + ssm:SendCommand"]
        FrontRole["Frontend role<br/>S3 sync + CF invalidation"]
    end

    subgraph Monitoring["Monitoreo de costos"]
        Budget["AWS Budget<br/>Forecast 80%"]
        CW["CloudWatch Alarm<br/>EstimatedCharges"]
        SNS["SNS Topic → alertEmail"]
    end

    User -->|HTTPS| DNS_LANDING
    User -->|HTTPS| DNS_SPA
    User -->|HTTPS| DNS_API
    DNS_LANDING --> CFL --> S3L
    DNS_SPA --> CFS --> S3S
    DNS_API --> CFA
    CFA -->|HTTP :80| DNS_ORIGIN
    DNS_ORIGIN --> EIP --> NGINX
    NGINX --> API
    NGINX --> GW
    API --> REDIS
    GW --> REDIS
    ONESHOT --> RDS
    API -->|5432 SG→SG| RDS
    GW -->|5432 SG→SG| RDS
    API -->|presign| MEDIA
    BackRole -->|docker push| ECR
    ECR -->|docker pull| API
    ECR -->|docker pull| GW
    BackRole -->|ssm:SendCommand| EIP
    SSM -->|user-data lee| API
    FrontRole -->|aws s3 sync| S3S
    FrontRole -.->|invalidate /*| CFS
    Budget --> CW --> SNS
```

## Flujo de request

```mermaid
sequenceDiagram
    participant U as Usuario
    participant CF as CloudFront (api)
    participant N as nginx (:80)
    participant A as api (:4000)
    participant G as gateway (:4001)
    participant DB as RDS PostgreSQL

    U->>CF: https://api.pahoy.online/v1/...
    CF->>N: HTTP origin (origin.pahoy.online → EIP)
    N->>A: /v1/ proxy
    A->>DB: SQL
    DB-->>A: Resultados
    A-->>U: JSON

    U->>CF: wss://api.pahoy.online/socket.io
    CF->>N: HTTP upgrade
    N->>G: /socket.io/ (Upgrade headers)
    G-->>U: eventos en tiempo real
```

## Flujo de deploy (CI/CD)

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant GH as GitHub Actions
    participant OIDC as IAM OIDC
    participant ECR as ECR
    participant H as EC2 host
    participant DB as RDS

    Note over Dev,DB: Backend (pahoy-backend)
    Dev->>GH: git push main
    GH->>OIDC: Request OIDC token
    OIDC-->>GH: Credenciales temporales
    GH->>ECR: docker push pahoy-api:latest + pahoy-gateway:latest
    GH->>H: aws ssm send-command (docker compose pull && up -d)
    H->>DB: db-extensions → db push + seed → db-index

    Note over Dev,DB: Frontend (pahoy-front)
    Dev->>GH: git push main
    GH->>GH: npm run build (VITE_API_URL, VITE_SOCKET_URL)
    GH->>H: (no aplica)
```

## Tabla de componentes

| Componente | Servicio AWS | Propósito |
|---|---|---|
| Networking | VPC + subnets + IGW (sin NAT) | Aislamiento de red |
| Base de datos | RDS PostgreSQL 18.3 (PostGIS) | Persistencia |
| Compute | EC2 t3.micro + Docker Compose + EIP | api + gateway + nginx + redis |
| Imágenes | ECR (pahoy-api, pahoy-gateway) | Registro de contenedores |
| Media | S3 privado + CORS | Uploads/reads presignados |
| Secretos | SSM SecureStrings + Secrets Manager (RDS) | Configuración de runtime |
| Frontend SPA | S3 + CloudFront + ACM | Hosting estático con CDN |
| Landing | S3 + CloudFront + ACM | Página estática |
| DNS | Route 53 | Dominios personalizados |
| CI/CD | IAM OIDC + 3 roles | Deploy sin credenciales estáticas |
| Monitoreo | Budget + CloudWatch + SNS | Alertas de costos |

## URLs

| Recurso | URL |
|---|---|
| Landing | https://pahoy.online |
| SPA | https://app.pahoy.online |
| API | https://api.pahoy.online |
| Origen | origin.pahoy.online (HTTP, solo CloudFront) |
| Región | us-east-1 |
