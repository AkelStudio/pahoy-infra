# PaHoy — Diagrama de Infraestructura AWS

```mermaid
graph TB
    %% === USUARIOS ===
    User([👤 Usuario])

    %% === DNS ===
    subgraph Route53["Route 53 — pahoy.online"]
        DNS_SPA["pahoy.online"]
        DNS_API["api.pahoy.online"]
    end

    %% === FRONTEND ===
    subgraph Frontend["Frontend — SPA Hosting"]
        CF["CloudFront CDN<br/>HTTPS · HTTP/2+3<br/>Security Headers<br/>SPA routing 403→index.html"]
        S3["S3 Bucket (privado)<br/>OAC · Sin acceso público<br/>Encriptación S3-managed"]
        ACM["ACM Certificate<br/>pahoy.online · DNS validation"]
    end

    %% === BACKEND ===
    subgraph Backend["Backend — API"]
        EB["Elastic Beanstalk<br/>Auto Scaling · Load Balanced<br/>Health Monitoring"]
        subgraph VPC["VPC (us-east-1)"]
            PubSub["Subnets Públicas"]
            PrivSub["Subnets Privadas"]
        end
        RDS["RDS PostgreSQL<br/>Encriptado · Secrets Manager"]
    end

    %% === CI/CD ===
    subgraph CICD["CI/CD — GitHub OIDC (sin credenciales)"]
        OIDC["IAM OIDC Provider<br/>token.actions.githubusercontent.com"]
        FrontRole["Frontend Deploy Role<br/>S3 sync + CF invalidation"]
        BackRole["Backend Deploy Role<br/>EB deploy permissions"]
    end

    %% === GITHUB ===
    subgraph GitHub["GitHub — AKTon-PaHoy"]
        FrontRepo["pahoy-front<br/>React SPA"]
        BackRepo["pahoy-backend<br/>API Server"]
    end

    %% === MONITORING ===
    subgraph Monitoring["Monitoreo de Costos"]
        Budget["AWS Budget<br/>Forecast 80%"]
        CWAlarm["CloudWatch Alarm<br/>EstimatedCharges"]
        SNS["SNS Topic<br/>→ alertEmail"]
    end

    %% === CONEXIONES USUARIO ===
    User -->|HTTPS| DNS_SPA
    User -->|HTTPS| DNS_API
    DNS_SPA --> CF
    DNS_API --> EB

    %% === CONEXIONES FRONTEND ===
    CF -->|OAC| S3
    ACM -.->|TLS| CF

    %% === CONEXIONES BACKEND ===
    EB --> PubSub
    PubSub --> PrivSub
    PrivSub --> RDS

    %% === CONEXIONES CI/CD ===
    FrontRepo -->|"push main"| OIDC
    BackRepo -->|"push main"| OIDC
    OIDC --> FrontRole
    OIDC --> BackRole
    FrontRole -->|"s3 sync"| S3
    FrontRole -.->|"invalidate /*"| CF
    BackRole -->|"create-app-version"| EB

    %% === CONEXIONES MONITORING ===
    Budget --> CWAlarm
    CWAlarm --> SNS
```

## Flujo de Request

```mermaid
sequenceDiagram
    participant U as Usuario
    participant R53 as Route 53
    participant CF as CloudFront
    participant S3 as S3 Bucket
    participant API as Elastic Beanstalk
    participant DB as RDS PostgreSQL

    U->>R53: pahoy.online
    R53->>CF: Alias A/AAAA
    CF->>S3: GET /index.html (OAC)
    S3-->>CF: SPA bundle
    CF-->>U: HTML + JS + CSS

    U->>R53: api.pahoy.online/datos
    R53->>API: CNAME
    API->>DB: SQL query
    DB-->>API: Resultados
    API-->>U: JSON response
```

## Flujo de Deploy (CI/CD)

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant GH as GitHub Actions
    participant OIDC as IAM OIDC
    participant S3 as S3 Bucket
    participant CF as CloudFront
    participant EB as Elastic Beanstalk

    Note over Dev,EB: Frontend Deploy (pahoy-front)
    Dev->>GH: git push main
    GH->>GH: npm ci && npm run build
    GH->>OIDC: Request OIDC token
    OIDC-->>GH: Temporary credentials
    GH->>S3: aws s3 sync dist/
    GH->>CF: create-invalidation /*

    Note over Dev,EB: Backend Deploy (pahoy-backend)
    Dev->>GH: git push main
    GH->>GH: build + package
    GH->>OIDC: Request OIDC token
    OIDC-->>GH: Temporary credentials
    GH->>EB: create-application-version
    GH->>EB: update-environment
```

## Tabla de Componentes

| Componente | Servicio AWS | Propósito |
|---|---|---|
| Networking | VPC + Subnets + NAT + IGW | Aislamiento de red |
| Base de Datos | RDS PostgreSQL | Persistencia de datos |
| Backend API | Elastic Beanstalk | Servidor de aplicación con auto-scaling |
| Frontend SPA | S3 + CloudFront + ACM | Hosting estático con CDN global |
| DNS | Route 53 | Resolución de dominio personalizado |
| CI/CD | IAM OIDC + 2 Roles | Deploy sin credenciales desde GitHub |
| Monitoreo | Budget + CloudWatch + SNS | Alertas de costos por email |

## URLs

| Recurso | URL |
|---|---|
| Frontend SPA | https://pahoy.online |
| Backend API | https://api.pahoy.online |
| Región | us-east-1 |
