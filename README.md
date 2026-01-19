# Task Processing Platform

A high-performance, robust task processing microservices platform built with **NestJS**, **PostgreSQL**, **Redis**, and **BullMQ**. Designed for scalability, reliability, and observability.

## 🚀 Key Features

- **Microservices Architecture**: Separate `api` and `worker` services for scalability and fault isolation.
- **Robust Task Lifecycle**: 
  - **Manual Enqueue**: Tasks start as `PENDING`, allowing for review before processing.
  - **Idempotency**: Prevents duplicate task processing using unique keys and payload hashing (24h standard TTL).
  - **Rate Limiting**: Intelligent, route-scoped, Redis-backed rate limiting (e.g., specific limits for task creation).
- **Resilience**:
  - **Atomic Transitions**: Database state changes are guarded by transactions to prevent data inconsistency.
  - **Exponential Backoff**: Automated retries for failed tasks.
  - **Graceful Shutdowns**: Ensures no data loss during deployments or crashes.
- **Full Observability**:
  - Prometheus metrics exposed at `/metrics`.
  - Structured JSON logging with correlation IDs.
  - Health checks for API, DB, Redis, and Worker heartbeat.
- **Developer Experience**: Docker Compose setup with pre-configured Adminer (DB) and Redis Commander.

---

## 🛠️ Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [Docker](https://www.docker.com/) & Docker Compose
- [npm](https://www.npmjs.com/)

---

## 🏁 Quick Start (Recommended)

This spins up the entire stack: API, Worker, Database, Redis, and Admin Dashboards.

1.  **Clone & Install**
    ```bash
    git clone <repo_url>
    cd task-processing-platform
    npm install
    ```

2.  **Environment Setup**
    ```bash
    cp .env.example .env
    # The default .env values work out-of-the-box with Docker
    ```

3.  **Start Services**
    ```bash
    docker-compose up --build -d
    ```

4.  **Access Dashboards**
    -   **API Base URL**: `http://localhost:3000`
    -   **Swagger Docs**: [http://localhost:3000/docs](http://localhost:3000/docs)
    -   **Prometheus Metrics**: [http://localhost:3000/metrics](http://localhost:3000/metrics)
    -   **BullMQ Board (Queues)**: [http://localhost:3000/queues](http://localhost:3000/queues)
    -   **Adminer (DB UI)**: [http://localhost:8080](http://localhost:8080) (System: PostgreSQL, Server: postgres, User: postgres, Pass: postgres, DB: task_db)
    -   **Redis Commander**: [http://localhost:8081](http://localhost:8081)

---

## 📡 API Examples

Explore the API using `curl` or the Swagger UI.

### 1. Create a Task
Creates a task in `PENDING` state.
```bash
curl -X POST http://localhost:3000/tasks \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: task-unique-001" \
  -d '{
    "type": "EMAIL",
    "priority": 1,
    "payload": { "subject": "Welcome", "email": "user@example.com" }
  }'
```

### 2. Enqueue a Task (Start Processing)
Moves task from `PENDING` to `QUEUED`.
```bash
curl -X POST http://localhost:3000/tasks/<TASK_ID>/enqueue
```

### 3. Get All Tasks (with Filters)
Fetch tasks with pagination and filtering.
```bash
curl "http://localhost:3000/tasks?page=1&limit=10&status=DONE"
```

### 4. Get Task Statistics
View counts of tasks by status.
```bash
curl http://localhost:3000/tasks/stats
```

### 5. Get Task Info
```bash
curl http://localhost:3000/tasks/<TASK_ID>
```

### 6. Get Task Lifecycle Events
Audit trail of all state changes.
```bash
curl http://localhost:3000/tasks/<TASK_ID>/events
```

### 7. Cancel a Task
Can only cancel tasks that are `PENDING` or `QUEUED`.
```bash
curl -X POST http://localhost:3000/tasks/<TASK_ID>/cancel
```

### 8. Delete a Task
Permanently remove a task and its history.
```bash
curl -X DELETE http://localhost:3000/tasks/<TASK_ID>
```

### 9. System Health Check
Verifies connectivity to DB, Redis, and Worker availability.
```bash
curl http://localhost:3000/health
```

---

## 🏗️ Design Decisions

### 1. **Manual Enqueue Flow**
**Decision**: Tasks are created in a `PENDING` state and require a separate API call to `enqueue`.
**Rationale**: This allows for a "draft" or review stage where tasks can be validated or cancelled before they ever hit the processing queue. It provides greater control to the client over *when* processing begins.

### 2. **Strict Idempotency**
**Decision**: We enforce idempotency using both a client-provided `Idempotency-Key` header AND a hash of the request payload.
**Rationale**: This prevents double-billing or duplicate operations even if the client retries aggressively. The combination ensures that if parameters change (different payload), a new task is created even if the key is reused (or rejected, depending on strictness), while identical requests return the cached result. We use a 24-hour TTL for these keys in Redis.

### 3. **Separate Worker Service**
**Decision**: The processing logic runs in a dedicated `worker` app, separate from the `api`.
**Rationale**: This allows independent scaling. If processing load increases (e.g., heavy report generation), we can scale up workers without modifying the API layer. It also isolates failures; a worker crash doesn't take down the REST API.

### 4. **Transactional State Integrity**
**Decision**: All state transitions (e.g., `PENDING` -> `QUEUED`) are wrapped in database transactions.
**Rationale**: To prevent "ghost" tasks where a task might be sent to Redis but fail to update in Postgres (or vice versa). We ensure that the database reflects the true state before dispatching to the queue.

### 5. **Redis-Backed Rate Limiting**
**Decision**: Rate limiting uses Redis rather than in-memory storage.
**Rationale**: This is crucial for a distributed system. If we run multiple API replicas, the rate limit counts must be shared across all instances to be effective.

---

## ⚖️ Tradeoffs

- **Complexity vs. Simplicity**: The microservices approach (API + Worker) introduces complexity in deployment and local testing (needing multiple processes) compared to a monolithic NestJS app. However, the scalability benefits for a background job platform outweigh this initial overhead.
- **Eventual Consistency**: While DB updates are atomic, the update from Worker back to DB (completion status) happens asynchronously. There is a tiny window where a user might explicitly query a task and see "PROCESSING" while the worker just finished. We mitigate this with polling and events.
- **Redis Dependency**: The system heavily relies on Redis for queues, rate limiting, and idempotency. Redis is a single point of failure unless configured in High Availability (Cluster/Sentinel) mode, which adds ops complexity.
- **Storage Overhead**: Storing every single task event (`task_events` table) provides excellent auditability but will grow rapidly. Archiving strategies are needed for long-term production use.

---

## 🔮 Future Improvements

If more time were available, the following enhancements would be prioritized:

1.  **Soft Delete Functionality**: Implement "soft delete" (e.g., `deleted_at` timestamp) instead of hard deletions for tasks. This allows for data recovery and better historical auditing.
2.  **Dead Letter Queues (DLQ)**: While we have retries, a dedicated UI/mechanism to manual inspect and "replay" permanently failed jobs from a DLQ would be valuable for operations.
3.  **Comprehensive CI/CD Pipeline**: Automate the `npm run test:e2e` suite in GitHub Actions to ensure no regression on PRs.
4.  **Granular Authorization**: Currently, the API is open. Implementing JWT/OAuth2 guards to restrict who can create or view tasks.
6.  **Production Docker Compose**: Create a dedicated `docker-compose.prod.yml` that utilizes multi-stage Docker builds to create lean, secure images (no devDependencies) for deployment.
7.  **WebSocket / Webhooks**: Instead of clients polling for `DONE` status, push notifications via WebSockets or Webhooks would improve efficiency.

---

## 🧪 Running Tests

A global E2E test setup mocks infrastructure connections for reliable testing.

```bash
# Run API tests
npm run test-api:e2e
```
