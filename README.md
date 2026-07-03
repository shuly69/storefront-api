<div align="center">

# 🛍️ Storefront API

**A headless e-commerce REST API built with NestJS, Prisma and PostgreSQL.**

Categories, a product catalogue and customer orders — with JWT authentication, role-based access control and transactional stock management.

[![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)](https://nestjs.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Jest](https://img.shields.io/badge/tested_with-Jest-C21325?logo=jest&logoColor=white)](https://jestjs.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

</div>

> This is a backend-only project, intentionally focused as a showcase of clean, production-shaped NestJS code rather than a full store.

<div align="center">
  <img src="docs/swagger-ui.png" alt="Swagger UI documenting the Storefront API endpoints" width="860" />
  <br />
  <sub>Interactive OpenAPI documentation, served at <code>/docs</code>.</sub>
</div>

---

## Table of contents

- [Highlights](#highlights)
- [Tech stack](#tech-stack)
- [Domain model](#domain-model)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Authentication flow](#authentication-flow)
- [API reference](#api-reference)
- [Example: placing an order](#example-placing-an-order)
- [Testing](#testing)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Design notes](#design-notes)
- [License](#license)

---

## Highlights

- **Layered architecture** — feature modules (`auth`, `users`, `categories`, `products`, `orders`, `health`) with thin controllers and testable services.
- **Prisma ORM** — typed schema, migrations, seeding and relational queries against PostgreSQL.
- **JWT auth + RBAC** — Passport JWT strategy, `@Roles()` metadata and a `RolesGuard` separating `ADMIN` and `CUSTOMER` capabilities.
- **Transactional orders** — placing an order validates availability, computes the total and decrements stock in a single database transaction; cancelling restocks the inventory.
- **Validation everywhere** — `class-validator` DTOs with a global `ValidationPipe` (whitelist + transform).
- **Consistent errors** — a Prisma exception filter maps `P2002` / `P2025` / `P2003` to `409` / `404` / `400` instead of leaking `500`s.
- **Pagination, filtering, search & sorting** on the product catalogue.
- **Fail-fast config** — environment variables validated at boot.
- **Rate limiting** via `@nestjs/throttler`.
- **OpenAPI / Swagger** docs generated from the code.
- **Tested** — unit tests (mocked Prisma) and an end-to-end suite (Supertest), wired into a GitHub Actions CI pipeline.
- **Dockerised** — multi-stage `Dockerfile` and a `docker-compose.yml` for local PostgreSQL.

---

## Tech stack

| Area       | Choice                                         |
| ---------- | ---------------------------------------------- |
| Runtime    | Node.js 22, TypeScript 5                       |
| Framework  | NestJS 11                                      |
| Database   | PostgreSQL 17                                  |
| ORM        | Prisma 6                                       |
| Auth       | Passport JWT, bcrypt                           |
| Validation | class-validator / class-transformer            |
| API docs   | Swagger (OpenAPI 3)                            |
| Testing    | Jest, Supertest                                |
| Tooling    | ESLint (flat config), Prettier, GitHub Actions |

---

## Domain model

```
User (ADMIN | CUSTOMER)
  └─ Order (PENDING | PAID | SHIPPED | CANCELLED)
       └─ OrderItem ── Product ── Category
```

- **User** — credentials and role.
- **Category** — groups products (`name`, unique `slug`).
- **Product** — catalogue item with `sku`, price (stored as an integer number of minor units), `stock` and an `isActive` flag.
- **Order** / **OrderItem** — a customer's order with per-line quantity and the unit price captured at purchase time, so later price changes never rewrite order history.

See [`prisma/schema.prisma`](prisma/schema.prisma) for the full schema.

---

## Architecture

A request flows through a predictable, layered pipeline:

```
HTTP request
   │
   ▼
ThrottlerGuard ──► JwtAuthGuard ──► RolesGuard        (cross-cutting guards)
   │
   ▼
ValidationPipe            (DTO validation + transform)
   │
   ▼
Controller               (routing, no business logic)
   │
   ▼
Service                  (business rules, transactions)
   │
   ▼
PrismaService ──► PostgreSQL
   │
   ▼
PrismaExceptionFilter    (maps DB errors to clean HTTP responses)
```

Controllers stay thin and declarative; all business logic lives in services, which makes them straightforward to unit-test with a mocked Prisma client.

---

## Getting started

### Prerequisites

- Node.js 20+ (developed on 22)
- Docker (for the local PostgreSQL instance)

### 1. Install & configure

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

### 2. Start PostgreSQL

```bash
docker compose up -d
```

Runs PostgreSQL 17 and publishes it on host port **5544** (mapped to the container's 5432) to avoid clashing with a local Postgres already using 5432.

### 3. Apply migrations & seed

```bash
npm run prisma:deploy     # apply migrations  (dev: npm run prisma:migrate)
npm run db:seed           # demo categories, products and users
```

The seed creates two accounts (password `Password123!` for both):

| Role     | Email                     |
| -------- | ------------------------- |
| Admin    | `admin@storefront.dev`    |
| Customer | `customer@storefront.dev` |

### 4. Run

```bash
npm run start:dev
```

| Resource   | URL                              |
| ---------- | -------------------------------- |
| API base   | `http://localhost:3000/api`      |
| Swagger UI | `http://localhost:3000/docs`     |
| Health     | `http://localhost:3000/api/health` |

> **Port already in use?** The HTTP port is configurable via `PORT` in `.env` (e.g. `PORT=3005`). Note that `/api` itself has no handler — it is only a route prefix, so `GET /api` returning `404` is expected; use `/api/health` or `/docs`.

---

## Authentication flow

The API is stateless and secured with JWT bearer tokens.

1. **Obtain a token** — `POST /api/auth/login` (or `/api/auth/register`) returns an `accessToken`.
2. **Send it** — attach `Authorization: Bearer <token>` to protected requests.
3. **In Swagger** — click **Authorize**, paste the token (without the `Bearer` prefix — Swagger adds it), and every protected endpoint is authorised. Thanks to `persistAuthorization`, the token survives a page reload.

Tokens expire after `JWT_EXPIRES_IN` (default `1d`). Roles are embedded in the token and enforced by `RolesGuard`.

---

## API reference

All routes are prefixed with `/api`. 🔒 = requires a bearer token.

### Auth

| Method | Path             | Access | Description                      |
| ------ | ---------------- | ------ | -------------------------------- |
| `POST` | `/auth/register` | Public | Register a customer, returns JWT |
| `POST` | `/auth/login`    | Public | Log in, returns JWT              |

### Users

| Method | Path         | Access     | Description            |
| ------ | ------------ | ---------- | ---------------------- |
| `GET`  | `/users/me`  | 🔒 Auth    | Current user's profile |
| `GET`  | `/users`     | 🔒 Admin   | List users (paginated) |
| `GET`  | `/users/:id` | 🔒 Admin   | Get a user by id       |

### Categories

| Method   | Path              | Access   | Description       |
| -------- | ----------------- | -------- | ----------------- |
| `GET`    | `/categories`     | Public   | List categories   |
| `GET`    | `/categories/:id` | Public   | Get one category  |
| `POST`   | `/categories`     | 🔒 Admin | Create a category |
| `PATCH`  | `/categories/:id` | 🔒 Admin | Update a category |
| `DELETE` | `/categories/:id` | 🔒 Admin | Delete a category |

### Products

| Method   | Path            | Access   | Description                                    |
| -------- | --------------- | -------- | ---------------------------------------------- |
| `GET`    | `/products`     | Public   | List with search / filter / sort / pagination  |
| `GET`    | `/products/:id` | Public   | Get one product                                |
| `POST`   | `/products`     | 🔒 Admin | Create a product                               |
| `PATCH`  | `/products/:id` | 🔒 Admin | Update a product                               |
| `DELETE` | `/products/:id` | 🔒 Admin | Delete a product                               |

Query parameters: `page`, `limit`, `search`, `categoryId`, `minPrice`, `maxPrice`, `isActive`, `sortBy` (`name` \| `priceCents` \| `createdAt`), `sortOrder` (`asc` \| `desc`).

### Orders

| Method  | Path                 | Access        | Description                         |
| ------- | -------------------- | ------------- | ----------------------------------- |
| `POST`  | `/orders`            | 🔒 Auth       | Place an order for the current user |
| `GET`   | `/orders/me`         | 🔒 Auth       | List the current user's orders      |
| `GET`   | `/orders`            | 🔒 Admin      | List all orders                     |
| `GET`   | `/orders/:id`        | 🔒 Owner/Admin| Get one order                       |
| `PATCH` | `/orders/:id/status` | 🔒 Admin      | Update order status                 |

---

## Example: placing an order

```bash
# 1. Log in and capture the token
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"customer@storefront.dev","password":"Password123!"}' \
  | jq -r .accessToken)

# 2. Order two units of a product
curl -X POST http://localhost:3000/api/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"productId":"<product-uuid>","quantity":2}]}'
```

Response (stock is decremented atomically, total computed server-side):

```jsonc
{
  "id": "…",
  "status": "PENDING",
  "totalCents": 2180,
  "items": [
    {
      "productId": "…",
      "quantity": 2,
      "unitPriceCents": 1090,
      "product": { "id": "…", "name": "Colombia Supremo 250g", "sku": "COF-COL-250" }
    }
  ]
}
```

Ordering enforces the business rules: unknown or inactive products are rejected (`400`/`404`), stock is checked (over-ordering → `400`), duplicate line items are merged before the check, and cancelling an unshipped order returns its stock to inventory.

---

## Testing

```bash
npm test          # unit tests (no database required)
npm run test:e2e  # end-to-end tests (requires a running, migrated, seeded DB)
npm run test:cov  # coverage
```

- **Unit tests** cover the auth flow and the order business rules (stock validation, duplicate-line merging, active-product checks) using an in-memory Prisma double.
- **E2E tests** boot the full application and exercise health, the public catalogue, validation and the register → login → profile flow.

---

## Scripts

| Script                   | Purpose                               |
| ------------------------ | ------------------------------------- |
| `npm run start:dev`      | Start with hot reload                 |
| `npm run build`          | Compile to `dist/`                    |
| `npm run start:prod`     | Run the compiled build                |
| `npm run lint`           | ESLint (auto-fix)                     |
| `npm run format`         | Prettier                              |
| `npm run prisma:migrate` | Create & apply a dev migration        |
| `npm run prisma:deploy`  | Apply existing migrations (CI / prod) |
| `npm run prisma:studio`  | Open Prisma Studio                    |
| `npm run db:seed`        | Seed demo data                        |

---

## Project structure

```
src/
├── auth/          # register/login, JWT strategy, guards wiring
├── users/         # profile + admin user listing
├── categories/    # category CRUD
├── products/      # product CRUD + search/filter/sort
├── orders/        # transactional ordering + status transitions
├── health/        # liveness + DB connectivity probe
├── common/        # decorators, guards, filters, shared DTOs
├── config/        # environment variable validation
├── prisma/        # PrismaService + global module
└── main.ts        # bootstrap, global pipes/filters, Swagger
prisma/
├── schema.prisma  # data model
├── migrations/    # SQL migrations
└── seed.ts        # demo data
```

---

## Design notes

- **Money as integers.** Prices and totals are stored in minor units (cents) to avoid floating-point rounding.
- **Prices captured on order.** `OrderItem.unitPriceCents` snapshots the price at purchase time so historical orders stay accurate when catalogue prices change.
- **Transactional integrity.** Stock validation, the order write and the stock decrement run inside a single Prisma transaction — they all succeed or all roll back.
- **Fail-fast configuration.** `src/config/env.validation.ts` validates required variables at boot, so misconfiguration surfaces immediately with a clear message.
- **Least-privilege reads.** Customers can only read their own orders; admins bypass the ownership check.

---

## License

Released under the [MIT License](LICENSE). Built as a portfolio project.
