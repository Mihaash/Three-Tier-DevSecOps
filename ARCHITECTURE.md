# Architecture

[Project README](README.md)

The system has three runtime tiers. React serves the Notes interface, Django implements the Notes API, and PostgreSQL stores the records. The build and deployment systems deliver new images and configuration to those tiers.

## Runtime on AWS EKS

```mermaid
flowchart LR
    Browser["Browser"] -->|"Application hostname"| FrontALB["Frontend ALB"]
    ApiClient["Direct API client"] -->|"API hostname"| ApiALB["Backend ALB"]
    Controller["AWS Load Balancer Controller"] -.->|"configures"| FrontALB
    Controller -.->|"configures"| ApiALB

    subgraph EKS["Amazon EKS · three-tier namespace"]
        FrontIngress["frontend-ingress"]
        BackIngress["backend-ingress"]
        FrontSvc["frontend Service · 3000"]
        ApiSvc["api Service · 8000"]
        UI["React frontend pods"]
        Django["Django API pods"]
        DBService["postgres-svc · 5432"]
        DB[("PostgreSQL 15")]
        Storage[("PVC and node-local hostPath PV")]

        FrontIngress -.->|"/"| FrontSvc
        FrontIngress -.->|"/api"| ApiSvc
        BackIngress -.->|"/api"| ApiSvc
        FrontSvc -.->|"selects"| UI
        ApiSvc -.->|"selects"| Django
        Django -->|"reads and writes notes"| DBService
        DBService --> DB
        DB --- Storage
    end

    Controller -.->|"watches"| FrontIngress
    Controller -.->|"watches"| BackIngress
    FrontALB -->|"/"| UI
    FrontALB -->|"/api"| Django
    ApiALB -->|"/api"| Django
```

The frontend Ingress routes `/` to the frontend and `/api` to Django on the same hostname, so the browser's Notes API calls use the frontend origin. The separate backend Ingress serves `/api` on its configured hostname. Both use IP targets. The referenced Services define the targets, and the ALBs forward traffic to the registered pod IPs. PostgreSQL is reached through its internal Service. [AWS Load Balancer Controller guide](https://docs.aws.amazon.com/eks/latest/userguide/aws-load-balancer-controller.html)

| Workload | Startup and health | Storage |
| --- | --- | --- |
| Frontend | Two replicas run the static React build as a non-root user. HTTP probes check `/`. | The npm cache uses a pod-local `emptyDir`. |
| Backend | Two non-root replicas wait for an authenticated `SELECT 1` in an init container. The entrypoint runs migrations and collects static files before starting Django. HTTP probes check `/api`. | Collected static files use a pod-local `emptyDir`. |
| PostgreSQL | One replica with a `Recreate` rollout strategy. Startup and readiness probes use `pg_isready` over TCP, and liveness checks the listening port. | The 1 GiB claim uses a `ReadWriteOnce` PV backed by `/data/postgres` on a worker node. |

Django's EKS probe at `/api` serves a lightweight response. The Compose health check calls `/api/notes/`, which also exercises the database. During a database incident, Django can still pass its HTTP probe while note operations fail.

## Local runtime

```mermaid
flowchart LR
    Browser["Browser"]
    Browser -->|"localhost:3000"| React["Frontend container"]
    Browser -->|"127.0.0.1:8000/api/notes/"| Django["Backend container"]
    Django -->|"three-tier-network · postgres-svc:5432"| DB[("PostgreSQL container")]
    DB --- Volume[("postgres-data volume")]
```

Compose waits for PostgreSQL before starting the API and waits for the Notes API before starting the frontend. The browser reaches Django through a published loopback port. Docker's internal DNS resolves `postgres-svc` for the backend. The [root Compose file](compose.yaml) defines this stack.

## Notes data and request flow

```mermaid
erDiagram
    NOTE {
        bigint id PK
        varchar title
        text content
        datetime created_at
    }
```

| Field | Source and behavior |
| --- | --- |
| `id` | Auto-generated primary key. The delete endpoint uses this value. |
| `title` | Required text limited to 100 characters. |
| `content` | Required text. The frontend preserves line breaks when displaying it. |
| `created_at` | Timestamp set when Django creates the record. The UI formats it for display. |

The [initial migration](app-code/backend/notes/migrations/0001_initial.py) creates the Note table. The [serializer](app-code/backend/notes/serializers.py) maps the four fields to JSON. The [frontend component](app-code/frontend/notes-frontend/src/components/Notes.js) manages loading, successful writes, retryable errors, and the delete confirmation.

```mermaid
sequenceDiagram
    participant U as Browser and React
    participant A as Django REST API
    participant P as PostgreSQL
    U->>A: GET /api/notes/
    A->>P: Read notes
    P-->>A: Note rows
    A-->>U: 200 and note list
    U->>A: POST /api/notes/ with title and content
    A->>P: Insert note
    A-->>U: 201 and saved note
    Note over U: User confirms deletion
    U->>A: DELETE /api/notes/{id}/
    A->>P: Delete note by ID
    A-->>U: 204 No Content
```

The UI removes a note after the API confirms deletion. An HTTP 404 also clears the local card because the ID is already absent, which covers a retry or deletion from another browser session. Other errors leave the card visible and allow retry.

## Build and release flow

```mermaid
flowchart LR
    Terraform["Terraform"] -->|"provisions"| EC2["Jenkins EC2 host"]
    AppGit["Application source in GitHub"] --> Jenkins["Frontend and backend jobs"]
    EC2 -.->|"runs"| Jenkins
    AppGit --> Gitleaks["GitHub Actions · Gitleaks"]
    Jenkins --> Quality["SonarQube and quality gate"]
    Quality --> SourceScan["Dependency-Check and Trivy filesystem scan"]
    SourceScan --> Build["Docker build and tag"]
    Build -->|"push build-number tag"| ECR[("AWS ECR")]
    ECR -->|"scan published image"| Scan["Trivy image scan"]
    Scan -->|"commit image tag"| GitOps["Deployment manifests in Git"]
    GitOps -->|"watch revision"| Argo["Argo CD"]
    Argo -->|"sync"| EKS["Amazon EKS"]
    ECR -->|"supply referenced images"| EKS
```

For each release, record the application commit, ECR image tag or digest, and GitOps manifest commit. Argo CD uses the Git revision to reconcile the Deployment. EKS then pulls the referenced image and replaces pods according to the rollout strategy. To roll back, restore the previous known-good reference through Git and check database migration compatibility before syncing. [Argo CD sync policy](https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/)

The [README's code review findings](README.md#code-review-findings) cover the current deployment constraints, including release repository alignment, credential handling, and node-local database storage.
