# Three-Tier DevSecOps · Notes on AWS EKS

**React · Django REST Framework · PostgreSQL · Jenkins · Terraform · Amazon ECR · Argo CD · Kubernetes · Prometheus · Grafana**

Notes is a responsive web application for creating, viewing and deleting saved notes. React and Material UI provide the browser interface, Django REST Framework implements the API, and PostgreSQL provides persistence. Docker Compose runs all three tiers locally. Jenkins, Amazon ECR, Argo CD and Amazon EKS form the release path. The project demonstrates infrastructure provisioning, continuous integration, security scanning, GitOps delivery, ingress routing and observability.

- **Project repository:** [Mihaash/Three-Tier-DevSecOps](https://github.com/Mihaash/Three-Tier-DevSecOps)
- **AWS region:** `us-west-2` (Oregon)
- **Application namespace:** `three-tier`
- **Scope:** educational deployment; production hardening and strict security gates are not yet complete.

## Contents

- [Project screenshots](#project-screenshots)
- [Architecture and data flow](#architecture)
- [CI/CD and GitOps workflow](#cicd-and-gitops-workflow)
- [Monitoring and observability](#monitoring-and-observability)
- [Technology stack](#technology-stack)
- [Repository map](#repository-map)
- [AWS deployment workflow](#aws-deployment-workflow)

## Project screenshots

### Notes application

![Notes app with the new note form and an empty saved notes panel](images/output.png)

The deployed Notes interface, opened through the frontend Application Load Balancer. The left panel contains the note editor, and the right panel shows the empty state before the first note is saved.

### Jenkins frontend pipeline

![Jenkins frontend job showing stage timings, scan artifacts, and a failed SonarQube quality gate](images/jenkins.png)

The Stage View shows the frontend checkout, code and dependency scans, Docker build, image scan, and ECR publication and verification stages. The page also lists the archived Dependency-Check and Trivy reports and shows a failed SonarQube quality gate.

### Argo CD deployment

![Argo CD dashboard showing five applications marked Healthy and Synced](images/argo%20cd.png)

Argo CD shows the frontend, backend, database, and both Ingress applications as **Healthy** and **Synced** in the `three-tier` namespace at the time of capture.

### AWS Application Load Balancers

![AWS EC2 console showing the active frontend and backend Application Load Balancers](images/aws.png)

The AWS console shows both internet-facing load balancers in Oregon. The selected frontend ALB's DNS name is the address shown in the Notes application screenshot.

## Architecture

### 1. End-to-end system architecture

The CI environment and EKS runtime are distinct. Terraform provisions the Jenkins infrastructure; the EKS cluster is created separately using eksctl. GitHub holds source and desired Kubernetes configuration, ECR stores image artifacts, and Argo CD reconciles manifests.

```mermaid
graph TB
    Dev["Developer"] -->|"Commit / push"| Git["GitHub repository"]
    Git -->|"Push / pull request"| Secrets["GitHub Actions - Gitleaks secret audit"]

    subgraph AWS ["AWS - us-west-2"]
        direction TB
        TF["Terraform"] --> State[("S3 encrypted state - DynamoDB state lock")]
        subgraph CI ["CI infrastructure - Jenkins VPC"]
            direction LR
            J["Jenkins on EC2 - Ubuntu 22.04"]
            Sonar["SonarQube - Static analysis and quality gate"]
            ODC["OWASP Dependency-Check"]
            Trivy["Trivy - Source and image scans"]
            Docker["Docker build"]
            J --> Sonar
            J --> ODC
            J --> Trivy
            J --> Docker
        end
        TF -->|"Provision EC2, network and IAM"| J
        ECR[("Amazon ECR - frontend / backend")]
        Docker -->|"Push images"| ECR

        subgraph Runtime ["Amazon EKS"]
            direction TB
            Argo["Argo CD - argocd namespace"]
            LBC["AWS Load Balancer Controller - kube-system"]
            subgraph App ["three-tier namespace"]
                direction LR
                F["React frontend - 2 replicas"]
                B["Django API - 2 replicas"]
                DB[("PostgreSQL 15 - 1 replica")]
                PVC[("PVC / hostPath PV")]
                B -->|"SQL - 5432"| DB
                DB --- PVC
            end
            subgraph Obs ["monitoring namespace"]
                P["Prometheus"]
                G["Grafana"]
                P --> G
            end
            Argo -->|"Reconcile manifests"| App
            P -.->|"Collect cluster metrics"| App
        end
        ALB["Internet-facing frontend ALB"]
        ALB -->|"/ - 3000"| F
        ALB -->|"/api - 8000"| B
        LBC -.->|"Reconcile Ingress and targets"| ALB
        ECR -->|"Kubelet pulls images"| F
        ECR -->|"Kubelet pulls images"| B
    end

    Git -->|"Checkout"| J
    J -.->|"Manifest update in numbered-tag workflow"| Git
    Git -->|"Watch desired revision"| Argo
    User["Web browser"] -->|"HTTP - port 80"| ALB
```

The dashed lines represent configuration, reconciliation or monitoring relationships, rather than the application's HTTP request path. Custom DNS can optionally map a domain to the ALB. The current Ingress definitions use HTTP only.

### 2. Kubernetes network and storage architecture

```mermaid
graph LR
    Client["Browser"] -->|"HTTP 80"| WebALB["Frontend ALB"]
    Client -.->|"Optional API hostname"| APIALB["Backend ALB"]

    subgraph K8S ["EKS - namespace three-tier"]
        direction TB
        FI["frontend-ingress"]
        BI["backend-ingress"]
        FS["frontend - ClusterIP :3000"]
        BS["api - ClusterIP :8000"]
        FP["Frontend pods x 2 - React static build"]
        BP["API pods x 2 - Django REST API"]
        PG["postgres-svc - ClusterIP :5432"]
        DB["Postgres pod x 1"]
        Claim["postgres-volume-claim - 1 GiB - RWO"]
        PV[("postgres-pv - hostPath /data/postgres")]
        DBSecret["postgres-sec"]
        PullSecret["ecr-registry-secret"]

        FI -.->|"/"| FS
        FI -.->|"/api"| BS
        BI -.->|"/api"| BS
        FS -.->|"role=frontend"| FP
        BS -.->|"role=api"| BP
        BP -->|"Database DNS"| PG
        PG -->|"app=postgres"| DB
        DB --- Claim
        Claim --- PV
        DBSecret -.-> DB
        DBSecret -.-> BP
        PullSecret -.-> FP
        PullSecret -.-> BP
    end

    FI -.->|"Listener rules"| WebALB
    BI -.->|"Listener rules"| APIALB
    WebALB -->|"/"| FP
    WebALB -->|"/api"| BP
    APIALB -->|"/api"| BP
```

The AWS Load Balancer Controller uses `target-type: ip`. The ALB therefore registers pod IPs as targets using the Ingress-referenced Services, rather than forwarding through a separate Service ClusterIP hop. PostgreSQL is kept behind an internal ClusterIP Service and is not exposed by either Ingress.

| Resource | Actual configuration in Git |
| --- | --- |
| Frontend Deployment | 2 replicas; container port 3000; UID 1001 |
| API Deployment | 2 replicas; container port 8000; UID 1000 |
| PostgreSQL Deployment | 1 replica; port 5432; Recreate strategy |
| Frontend Service | `frontend`, ClusterIP, selector `role: frontend` |
| Backend Service | `api`, ClusterIP, selector `role: api` |
| Database Service | `postgres-svc`, ClusterIP, selector `app: postgres` |
| Database storage | 1 GiB ReadWriteOnce PVC, static node-local hostPath PV |
| Application Ingress | `frontend-ingress` routes `/` and `/api`; `backend-ingress` routes `/api` |
| Image references | Separate ECR repositories, both currently tagged `latest`, with `imagePullPolicy: Always` |

## CI/CD and GitOps workflow

### 3. Pipeline checked into the repository

```mermaid
graph TD
    Start["Jenkins job starts"] --> Checkout["Clean workspace - Checkout GitHub main"]
    Checkout --> SAST["SonarQube analysis"]
    SAST --> Gate["Quality gate report"]
    Gate --> SCA["OWASP Dependency-Check"]
    SCA --> FS["Trivy filesystem scan"]
    FS --> Build["Docker build"]
    Build --> Push["Push ECR image :BUILD_NUMBER"]
    Push --> Scan["Trivy scan published image"]
    Scan --> Change["Checkout manifest Git - Update deployment image tag"]
    Change --> Commit["Commit and push"]
    Commit --> Sync["Argo CD sync"]
    Sync --> Rollout["Deployment rollout"]
    Rollout --> Verify["Health and route verification"]
```

Both checked-in pipelines follow this stage order:

| Stage | Responsibility |
| --- | --- |
| Cleaning Workspace | Remove files left by the previous build |
| Checkout from Git | Fetch source from the main branch |
| SonarQube Analysis | Analyze the selected application directory |
| Quality Check | Wait for the analysis decision; configured with `abortPipeline: false` |
| OWASP Dependency-Check Scan | Examine dependencies and publish an XML report |
| Trivy File Scan | Save source scan results to `trivyfs.txt` |
| Docker Image Build | Build the appropriate Dockerfile |
| ECR Image Pushing | Authenticate and push a numbered image tag |
| TRIVY Image Scan | Scan the numbered image **after publication**; write `trivyimage.txt` |
| Checkout Code | Fetch the deployment repository |
| Update Deployment file | Modify the manifest and push a commit, if successful |

Source: [frontend Jenkinsfile](jenkins-pipeline/jenkinsfile-frontend) and [backend Jenkinsfile](jenkins-pipeline/jenkinsfile-backend). These are intended to implement GitOps by changing the image reference in Git; the frontend deployment checkout still points to the upstream repository and must be corrected before using it to update this project. Neither checked-in Jenkinsfile establishes a push webhook or a complete blocking security policy by itself.

GitHub Actions separately runs Gitleaks through [secret-scan.yml](.github/workflows/secret-scan.yml) and [security.yml](.github/workflows/security.yml). These overlapping workflows perform secret audits independently of Jenkins. They do not by themselves trigger or block Jenkins.

### 4. Current development workflow — latest-only images

The recent Jenkins job configuration shown in deployment logs differs from the checked-in scripts: the job builds and scans a local image, pushes the `latest` tag only, verifies the image in ECR, and archives reports. A quality-gate failure can mark a development build `UNSTABLE` without stopping publication.

```mermaid
graph LR
    A["GitHub main"] --> J["Jenkins"]
    J --> Q["SonarQube + dependency scan - Trivy filesystem scan"]
    Q --> B["Docker build :latest"]
    B --> T["Trivy image scan"]
    T --> E[("Amazon ECR :latest")]
    E --> V["Verify published digest"]
    V -->|"Explicit restart or new pod"| K["EKS workload"]
    E -.->|"Image pull at startup"| K
    Git["Unchanged :latest manifest"] --> Argo["Argo CD"]
    Argo --> K
```

An ECR push is not a Kubernetes rollout. If the Git manifest still uses the same `latest` tag, Argo CD does not observe a new desired image reference from that push alone. Kubernetes checks the image when starting a container, not continuously for already-running containers. For this development mode:

After publishing an intentional latest-only release, verify the published images and their digests in ECR. Refresh the affected Kubernetes Deployment and confirm that the rollout finishes successfully.

For reproducible GitOps releases, prefer unique build tags (or immutable image digests), scan before publication, commit the verified reference to this repository, then let Argo CD reconcile. Do not mix numbered-tag and latest-only release conventions unintentionally.

## Monitoring and observability

```mermaid
graph LR
    EKS[Amazon EKS] --> NE[Node Exporter]
    EKS --> KSM[Kube State Metrics]
    NE --> P[Prometheus]
    KSM --> P
    P --> G[Grafana]
    P --> AM[Alertmanager]
```

The monitoring stack is installed separately from the application workloads.

## Technology stack

| Category | Technologies |
| --- | --- |
| Presentation | React 18, JavaScript, Material UI, Axios, CSS |
| Business logic | Python 3.12, Django 5.1.3, Django REST Framework 3.15.2 |
| Data | PostgreSQL 15, Django ORM and migrations |
| Local containers | Docker, Docker Compose |
| Infrastructure | Terraform, Ubuntu 22.04 EC2, VPC, subnet, IGW, route table, IAM |
| CI | Jenkins, GitHub, SonarQube, OWASP Dependency-Check, Trivy, Gitleaks |
| Artifacts | Amazon ECR |
| GitOps / delivery | Argo CD, Kubernetes manifests |
| Runtime and networking | Amazon EKS, eksctl, Helm, AWS Load Balancer Controller, ALB |
| Observability | Prometheus, Grafana, kube-state-metrics, node exporter, Alertmanager (monitoring stack installed separately) |

## Repository map

| Path | Responsibility |
| --- | --- |
| [app-code/frontend/notes-frontend](app-code/frontend/notes-frontend/) | React UI, Axios client, component tests and frontend Dockerfile. |
| [app-code/backend](app-code/backend/) | Django configuration, Notes API, schema migrations, startup script and backend Dockerfile. |
| [jenkins-pipeline](jenkins-pipeline/) | CI, image publication and deployment tag updates. |
| [jenkins-server-terraform](jenkins-server-terraform/) | Jenkins infrastructure and EC2 bootstrap. |
| [kubernetes-manifests](kubernetes-manifests/) | Workloads, Services, Ingresses and database storage. |
| [.github/workflows](.github/workflows/) | Repository secret-scanning workflows. |
| [compose.yaml](compose.yaml) | Local development orchestration. |

## AWS deployment workflow

### Step 1 — Terraform: create the Jenkins server

The [Terraform module](jenkins-server-terraform/) provisions the following resources (defaults in the reviewed code):

| Resource | Configuration |
| --- | --- |
| VPC | `10.0.0.0/16` |
| Public subnet | `10.0.1.0/24`, `us-west-2a` |
| Connectivity | Internet gateway, public route table, public IPv4 |
| EC2 | Ubuntu 22.04 AMD64, default `m7i-flex.large`, 30 GB root volume |
| IAM | EC2 role `jenkins-server-iam-role` and instance profile |
| Remote state | S3, encryption enabled, DynamoDB lock table |

```mermaid
graph LR
    Terraform["Terraform CLI"] -->|"State and locking"| State[("S3 + DynamoDB")]
    Terraform --> VPC["VPC 10.0.0.0/16"]
    subgraph Network ["Jenkins network"]
        IGW["Internet Gateway"] --> RT["Public route table"]
        RT --> Subnet["Public subnet 10.0.1.0/24"]
        Subnet --> EC2["EC2 - Ubuntu 22.04"]
        SG["Security group"] -.-> EC2
        IAM["IAM instance profile"] -.-> EC2
    end
    VPC --> Subnet
    EC2 --> Bootstrap["Cloud-init: tools-install.sh"]
    Bootstrap --> Tools["Jenkins - Docker - SonarQube - AWS CLI - kubectl - eksctl - Terraform - Trivy - Helm"]
```

Before applying, configure your own state bucket, DynamoDB lock table and EC2 key pair in the module; review and restrict ingress rules. The state backend resources must exist before initialization.

Initialize and validate the Terraform configuration, review the infrastructure plan and estimated costs, then apply the approved plan. Review the outputs to identify the provisioned Jenkins server.

The bootstrap installs Java 21, Jenkins, Docker and the listed CLI tools. It starts SonarQube Community as a Docker container. It does not provision the EKS cluster or ECR repositories through Terraform.

### Step 2 — Configure Jenkins and SonarQube

Configure the Jenkins Pipeline, Git, Credentials Binding, Workspace Cleanup, NodeJS, SonarQube Scanner, OWASP Dependency-Check and Docker-related plugins. Use the AWS Credentials plugin if the job explicitly binds `aws-key`.

| Jenkins tool / setting | Expected name |
| --- | --- |
| JDK installation | `jdk` |
| NodeJS installation | `nodejs` |
| SonarQube Scanner | `sonar-scanner` |
| Dependency-Check | `DP-Check` |
| SonarQube server | `sonar-server` |

Configure the SonarQube server URL and a newly generated token in Jenkins. Configure its webhook to the Jenkins `/sonarqube-webhook/` endpoint. Restrict administrative access and rotate exposed tokens before running the pipelines.

Match the credentials IDs to the pipeline actually used:

| Credential ID | Use |
| --- | --- |
| `ACCOUNT_ID` | AWS account ID |
| `backend` | Backend repository name (checked-in backend pipeline) |
| `ECR_REPO_FRONTEND` | Frontend repository name (checked-in frontend pipeline) |
| `Mickey` | Git username/PAT binding in the backend and recent adjusted jobs |
| `GITHUB`, `github` | Older frontend checkout and push IDs; align to a correctly authorized credential |
| `sonar-token` | SonarQube token |
| `frontend`, `aws-key` | Used in the latest-only job configuration supplied separately |

Prefer short-lived AWS role credentials to static AWS keys. If the job verifies ECR images, grant its actual IAM identity the required verification action on the intended repositories. The Terraform role currently lacks `ecr:DescribeImages`.

### Step 3 — Prepare ECR and EKS

Using an authorized AWS identity, create the private ECR repositories named `frontend` and `backend` if they do not already exist.

Configure access to the existing `three-tier-k8s-eks-cluster` EKS cluster and verify that its worker nodes are ready.

For a new environment, first create an appropriately sized cluster using eksctl. Install the AWS Load Balancer Controller using a compatible IAM policy and service-account identity; follow the [AWS installation guide](https://docs.aws.amazon.com/eks/latest/userguide/lbc-helm.html). Update the controller and kubectl to versions compatible with the selected cluster.

Build/push both application images before the application Deployments are synchronized. Make sure the image tag referenced by each manifest exists in ECR.

### Step 4 — Prepare Kubernetes configuration

Create the `three-tier` namespace. Provide the `postgres-sec` Secret through an authorized secret-management process, with keys `username` and `password`. Before syncing the database directory, remove or exclude the placeholder Secret from the desired state so it cannot overwrite real credentials. Do not commit plaintext or Base64-encoded passwords.

For ECR access, prefer an EKS node IAM role with the necessary scoped pull permissions and remove unneeded `imagePullSecrets` references from Git. If using the existing `ecr-registry-secret` approach, refresh the temporary ECR authorization token before it expires. The standard regional token lasts 12 hours.

### Step 5 — Argo CD: synchronize desired state

Install Argo CD in its own namespace using a pinned, supported release. Open its UI securely, configure Git access and create five applications using this repository, branch `main`, and destination namespace `three-tier`.

| Application | Source path |
| --- | --- |
| Database | `kubernetes-manifests/database` |
| Backend | `kubernetes-manifests/backend` |
| Frontend | `kubernetes-manifests/frontend` |
| Backend ingress | `kubernetes-manifests/backend-ingress` |
| Frontend ingress | `kubernetes-manifests/frontend-ingress` |

Sync the database first, then backend and frontend, then Ingresses. Enable automated synchronization according to your release policy. Review prune and self-heal behavior before enabling them. The repository contains Kubernetes workload manifests, but Argo CD Application objects are configured separately.

Verify that the Argo CD applications are synchronized and that the Deployments, Pods, Services, storage claims and Ingresses are healthy.
