# CodeShodhak (AI Code Review Agent)

> **Automated, Enterprise-Grade AI Pull Request Analysis & Quality Gate Engine**

CodeShodhak is an intelligent, multi-tenant AI code review platform designed to automate pull request analysis, enforce coding standards, detect security vulnerabilities, calculate technical debt, and evaluate SonarQube-style Quality Gates. Powered by **LangGraph** multi-agent orchestration, **Google Gemini AI**, **ChromaDB RAG vector search**, and **AST static analysis**, CodeShodhak acts as an automated senior reviewer directly within your GitHub workflow.

---

## Table of Contents
- [Product Overview](#product-overview)
- [Key Features & Functionality](#key-features--functionality)
- [Architecture Overview](#architecture-overview)
- [Tech Stack](#tech-stack)
- [Repository Structure](#repository-structure)
- [Environment Variables & Configuration](#environment-variables--configuration)
- [Setup & Installation](#setup--installation)
- [Running the Application](#running-the-application)
- [Main Workflows & UI Pages](#main-workflows--ui-pages)
- [Backend & API Overview](#backend--api-overview)
- [Key Implementation Notes](#key-implementation-notes)
- [Known Limitations](#known-limitations)
- [License](#license)

---

## Product Overview

Manual code reviews often become bottlenecks in rapid engineering cycles. CodeShodhak bridges this gap by automatically evaluating pull requests against custom organizational standards, security policies, and maintainability metrics the instant a PR is opened or updated on GitHub.

### Why CodeShodhak?
- **Automated Quality Gates**: Evaluates Reliability, Security, and Maintainability ratings (A–E) and blocks PR merges if Quality Gates fail.
- **RAG-Enhanced Rule Enforcement**: Uses ChromaDB vector search to retrieve relevant coding standards dynamically for every changed file.
- **AST-Guided Analysis**: Uses Abstract Syntax Tree (AST) parsing to extract structural code flow steps, complexity scores, and precise issue locations.
- **GitHub App & Webhook Integration**: Automatically runs on PR creation/synchronization and posts inline review comments directly on GitHub diffs.
- **Multi-Tenant Enterprise SaaS**: Supports multi-tenant workspace isolation, role-based access control (RBAC), and custom quality profiles.

---

## Key Features & Functionality

### 1. Multi-Agent Review Pipeline (LangGraph)
CodeShodhak executes a multi-step directed graph pipeline for every review:
- **`fetch_pr_data`**: Downloads PR diffs, metadata, and modified file patches via GitHub APIs.
- **`retrieve_standards`**: Queries ChromaDB vector store to retrieve relevant coding guidelines.
- **`consolidated_verifier`**: Invokes LLM (Gemini 2.5 Flash / Gemini 1.5 Pro) to analyze code diffs against retrieved standards and AST tags.
- **`adjudicate_findings`**: Deduplicates findings, verifies exploit severity, and filters out false positives.
- **`validate_fix`**: Verifies remediation steps and complexity scores.
- **`aggregate_results`**: Computes SonarQube ratings (A–E), technical debt (in minutes and debt ratio %), and Quality Gate pass/fail status.
- **`post_review`**: Posts review summary comments and inline code suggestions back to GitHub.

### 2. SonarQube-Style Ratings & Quality Gates
- **Metric Categories**: `BUG`, `SECURITY`, `STYLE`, `BEST_PRACTICE`, `PERFORMANCE`.
- **Rating Grades**: Assigns **A**, **B**, **C**, **D**, or **E** ratings for:
  - **Reliability Rating** (Bugs)
  - **Security Rating** (Vulnerabilities & Security Hotspots)
  - **Maintainability Rating** (Code Smells)
- **Technical Debt Tracking**: Calculates estimated remediation time in minutes and total debt ratio %.
- **Quality Gate Enforcement**: Determines if a PR is **PASSED** or **FAILED**. Blocks merge button in UI if Quality Gate fails.

### 3. Rules Manager & Custom Profiles
- **Rule Catalog**: Central repository of rules with custom severity overrides (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO`).
- **AI Rule Generation**: AI-assisted wizard to generate custom rule definitions from plain English prompts or guidelines documents.
- **Path Exclusions**: Exclude specific file glob patterns (e.g. `src/**/*.spec.ts`, `docs/**`) from rule enforcement.

### 4. Multi-Tenant Architecture & SSO
- **Workspace Isolation**: Multi-tenant database schema (`tenants`, `tenant_memberships`, `repository_ownership`).
- **GitHub OAuth SSO**: Authentication via GitHub OAuth2 with session JWT tokens.
- **Developer Bypass Mode**: Quick bypass toggle for local testing without OAuth credentials.

---

## Architecture Overview

```mermaid
flowchart TD
    subgraph GitHub
        PR[GitHub Pull Request Event]
        Webhook[GitHub Webhook / App Event]
    end

    subgraph FastAPI Backend
        API[FastAPI Router /api/webhook]
        Graph[LangGraph State Graph Orchestrator]
        AST[AST Parser & Profiler]
        RAG[ChromaDB Vector Store]
        DB[(PostgreSQL / SQLite Database)]
    end

    subgraph LLM Provider
        Gemini[Google Gemini 2.5 Flash / 1.5 Pro]
        Ollama[Ollama / Local LLM Fallback]
    end

    subgraph React Frontend
        UI[Vite + React Light Mode SaaS UI]
    end

    PR --> Webhook
    Webhook --> API
    API --> Graph
    Graph --> AST
    Graph --> RAG
    Graph --> Gemini
    Graph --> DB
    UI <--> API
```

---

## Tech Stack

### Backend
- **Framework**: Python 3.10+ / [FastAPI](https://fastapi.tiangolo.com/)
- **Orchestration**: [LangGraph](https://github.com/langchain-ai/langgraph) / LangChain
- **AI / LLM**: `google-genai` SDK (Google Gemini 2.5 Flash & 1.5 Pro) with fallback for Ollama / OpenAI-compatible models
- **Vector Database**: [ChromaDB](https://www.trychroma.com/) (RAG vector store)
- **Relational Database**: SQLAlchemy ORM (SQLite default, PostgreSQL production support)
- **Authentication**: PyJWT, OAuth2, Passlib

### Frontend
- **Framework**: React 18 / [Vite 8](https://vitejs.dev/)
- **Icons & UI**: [Lucide React](https://lucide.dev/), Vanilla CSS3 (Custom Enterprise Light Mode tokens & components)
- **Routing**: React Router DOM v6
- **Markdown Rendering**: `react-markdown`, `remark-gfm` with custom syntax highlighter codeblocks

---

## Repository Structure

```text
├── backend/
│   ├── app/
│   │   ├── agent/             # LangGraph workflow, nodes, RAG, quality gate, AST profiler
│   │   │   ├── graph.py       # StateGraph orchestrator & run_review entrypoint
│   │   │   ├── nodes.py       # Pipeline execution nodes (fetch, retrieve, verify, post)
│   │   │   ├── rag.py         # ChromaDB vector store integration
│   │   │   ├── quality_gate.py# Rating calculations & Quality Gate rules engine
│   │   │   ├── ast_parser.py  # Code AST parser & code flow extractor
│   │   │   └── rules_catalog.py# Preset rule definitions catalog
│   │   ├── db/                # Database models, connection session, and migrations
│   │   │   ├── models.py      # SQLAlchemy schemas (User, Tenant, PR, Finding, etc.)
│   │   │   ├── session.py     # Database-agnostic startup migration engine
│   │   │   └── seed.py        # Database seed data
│   │   ├── routes/            # API endpoints
│   │   │   ├── dashboard.py   # Stats, PRs, findings, rules, and audit logs APIs
│   │   │   └── github.py      # GitHub App installations & user repository sync APIs
│   │   ├── auth.py            # OAuth authentication, JWT tokens, and user endpoints
│   │   ├── webhook.py         # GitHub Webhook handler endpoint
│   │   ├── config.py          # Application settings & environment variables loader
│   │   └── main.py            # FastAPI entry point & CORS configuration
│   └── requirements.txt       # Python dependencies
├── frontend/
│   ├── src/
│   │   ├── components/        # Header, Logo, FormattedMarkdown, RuleDetailModal
│   │   ├── pages/             # Dashboard, PRDetails, RulesManager, ConnectRepos, Login
│   │   ├── App.jsx            # Main app router & authentication context provider
│   │   ├── index.css          # Design tokens, Light Mode themes, and glassmorphism styles
│   │   └── main.jsx           # React app entry point
│   ├── index.html             # HTML template & browser tab title
│   ├── package.json           # Frontend dependencies
│   └── vite.config.js         # Vite configuration
├── run.py                     # Parallel dev server runner (backend: 8000, frontend: 5173)
├── .env                       # Environment configuration file
└── README.md                  # Project documentation
```

---

## Environment Variables & Configuration

Create a `.env` file in the root directory (or update the existing `.env`):

```ini
# Server Configuration
BACKEND_PORT=8000
FRONTEND_URL=http://localhost:5173

# Database (SQLite default for local development, PostgreSQL for production)
DATABASE_URL=sqlite:///./ai_review.db
# DATABASE_URL=postgresql://user:password@localhost:5432/codeshodhak

# ChromaDB RAG Directory
CHROMA_PERSIST_DIR=./chroma_db

# Google Gemini API Key
GOOGLE_API_KEY=your_gemini_api_key_here

# GitHub OAuth Credentials (for Login SSO)
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
GITHUB_REDIRECT_URI=http://localhost:8000/api/auth/github/callback

# GitHub App Credentials (for Webhook & Repository Access)
GITHUB_TOKEN=your_github_pat_if_using_pat
GITHUB_WEBHOOK_SECRET=your_webhook_secret
GITHUB_APP_ID=your_github_app_id
GITHUB_APP_PRIVATE_KEY=your_github_app_private_key_pem
GITHUB_APP_NAME=codeshodhak

# JWT Authentication
JWT_SECRET=super-secret-jwt-key-change-in-prod
JWT_ALGORITHM=HS256
JWT_EXPIRE_MINUTES=1440
```

---

## Setup & Installation

### Prerequisites
- **Python**: 3.10 or higher
- **Node.js**: 18.0 or higher
- **Git**: Installed on system

### 1. Clone Repository
```bash
git clone https://github.com/Satyendra13/ai_code_review_agent.git
cd ai_code_review_agent
```

### 2. Backend Environment Setup
```bash
# Create Python virtual environment
python -m venv .venv

# Activate virtual environment
# On Windows (PowerShell):
.venv\Scripts\Activate.ps1
# On Linux/macOS:
source .venv/bin/activate

# Install Python dependencies
pip install -r backend/requirements.txt
```

### 3. Frontend Setup
```bash
cd frontend
npm install
cd ..
```

---

## Running the Application

### Option A: Automatic Concurrent Runner (Recommended)
Run the root launcher script to start both the FastAPI backend and Vite frontend in parallel with auto-restart:

```bash
python run.py
```

- **Frontend Interface**: [http://localhost:5173](http://localhost:5173)
- **Backend API**: [http://localhost:8000](http://localhost:8000)
- **API Interactive Documentation**: [http://localhost:8000/docs](http://localhost:8000/docs)

### Option B: Manual Launch

#### Launch Backend:
```bash
cd backend
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### Launch Frontend:
```bash
cd frontend
npm run dev
```

---

## Main Workflows & UI Pages

1. **Login Page (`/login`)**: Sleek authentication interface supporting GitHub OAuth SSO and a quick Developer Bypass button for testing.
2. **Dashboard (`/`)**: Main hub displaying SonarQube-style overall pass rates, total pull requests, active security hotspots, technical debt metrics, recent pull requests, and audit logs.
3. **PR Detail View (`/pr/:id`)**: Split-screen code review page featuring:
   - Quality Gate circular indicator & ratings summary (Reliability, Security, Maintainability).
   - Dynamic issue filtering by status (`OPEN`, `RESOLVED`, `FALSE_POSITIVE`) and severity (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO`).
   - Integrated AI Chat Assistant to ask questions about PR findings.
   - Code Changes diff viewer.
   - Quality Gate Merge Button (blocked if Quality Gate fails).
4. **Connect Repositories (`/repos/connect`)**: GitHub organization repository management interface to onboard repositories for AI review.
   - **Index Repository Memory Control**: Added **Index Memory** button next to onboarded repositories allowing developers to index codebase memory on demand.
   - Implemented a dynamic loading state: during indexing, the button is disabled, updates its label to "Indexing...", and displays an active spinning loader.
5. **Quality Profiles & Rules Manager (`/rules`)**: Catalog of active rules, severity configuration, AI rule generation wizard, and path exclusion controls.

---

## Backend & API Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/webhook` | GitHub Webhook listener for `pull_request` events |
| `GET` | `/api/auth/github` | Initiates GitHub OAuth SSO flow |
| `GET` | `/api/auth/dev-login` | Developer bypass authentication for local testing |
| `GET` | `/api/dashboard/stats` | Retrieves top-level dashboard metrics & ratings |
| `GET` | `/api/dashboard/prs` | Lists all pull requests with filters |
| `GET` | `/api/dashboard/pr/{id}` | Fetches full PR review details, diffs, and findings |
| `POST` | `/api/dashboard/pr/{id}/reanalyze` | Triggers a fresh review pipeline execution |
| `POST` | `/api/dashboard/pr/{id}/merge` | Merges the pull request via GitHub API |
| `GET` | `/api/dashboard/rules` | Retrieves rules catalog and repo overrides |
| `POST` | `/api/dashboard/rules/generate-ai` | Generates new rule definitions using Gemini AI |
| `POST` | `/api/dashboard/rules/{id}/exclusions` | Adds path exclusions to a rule |

---

## Key Implementation Notes

- **Database-Agnostic Migrations**: The `init_db()` startup function in `backend/app/db/session.py` uses SQLAlchemy's `inspect(engine)` to inspect tables on startup. It automatically executes `ALTER TABLE` statements to add missing columns (such as `tenant_id`) across SQLite and PostgreSQL databases without requiring manual Alembic scripts.
- **Model Router**: The `backend/app/agent/model_router.py` utility automatically evaluates the diff size and complexity to route standard reviews to `gemini-2.5-flash` and large, high-risk PRs to `gemini-1.5-pro`.

---

## Known Limitations

- **GitHub API Rate Limits**: Unauthenticated or low-tier GitHub OAuth tokens may be subject to standard GitHub API rate limits during bulk repository sync.
- **Sandboxed Execution**: Code fix validation currently simulates execution outputs in the graph pipeline (`validate_fix` node) unless connected to a dedicated runner environment.

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
