# Storefront API

A headless e-commerce REST API built with **NestJS**, **Prisma** and **PostgreSQL**. It models a small online shop — categories, a product catalogue and customer orders — with JWT authentication, role-based access control and transactional stock management.

The project is intentionally focused: it is a backend-only showcase of clean, production-shaped NestJS code rather than a full store.

---

## Highlights

- **Layered architecture** — feature modules (`auth`, `users`, `categories`, `products`, `orders`, `health`) with thin controllers and testable services.
- **Prisma ORM** — typed schema, migrations, seeding and relational queries against PostgreSQL.
- **JWT auth + RBAC** — Passport JWT strategy, `@Roles()` metadata and a `RolesGuard` separating `ADMIN` and `CUSTOMER` capabilities.
- **Transactional orders** — placing an order validates availability, computes the total and decrements stock in a single database transaction; cancelling restocks the inventory.
- **Validation everywhere** — `class-validator` DTOs with a global `ValidationPipe` (whitelist + transform).
- **Consistent errors** — a Prisma exception filter maps `P2002`/`P2025`/`P2003` to `409`/`404`/`400` instead of leaking `500`s.
- **Pagination, filtering, search & sorting** on the product catalogue.
- **Rate limiting** via `@nestjs/throttler`.
- **OpenAPI / Swagger** docs generated from the code.
- **Tested** — unit tests (mocked Prisma) and an end-to-end suite (Supertest) plus a GitHub Actions CI pipeline.
- **Dockerised** — multi-stage `Dockerfile` and a `docker-compose.yml` for local PostgreSQL.

---

## Tech stack

| Area            | Choice                                             |
| --------------- | -------------------------------------------------- |
| Runtime         | Node.js 22, TypeScript 5                           |
| Framework       | NestJS 11                                          |
| Database        | PostgreSQL 17                                      |
| ORM             | Prisma 6                                           |
| Auth            | Passport JWT, bcrypt                               |
| Validation      | class-validator / class-transformer                |
| API docs        | Swagger (OpenAPI 3)                                |
| Testing         | Jest, Supertest                                    |
| Tooling         | ESLint (flat config), Prettier, GitHub Actions     |

---

## Domain model

```
User (ADMIN | CUSTOMER)
  └─ Order (PENDING | PAID | SHIPPED | CANCELLED)
       └─ OrderItem ── Product ── Category
```

- **User** — credentials and role.
- **Category** — groups products (`name`, unique `slug`).
- **Product** — catalogue item with `sku`, price (stored as integer minor units), `stock` and an `isActive` flag.
- **Order** / **OrderItem** — a customer's order with per-line quantity and the unit price captured at purchase time, so later price changes never rewrite order history.

See [`prisma/schema.prisma`](prisma/schema.prisma) for the full schema.

---

## Getting started

### Prerequisites

- Node.js 20+ (developed on 22)
- Docker (for the local PostgreSQL instance)

### 1. Install & configure

```bash
npm install
cp .env.example .env   # Windows: copy .env.example .env
```

### 2. Start PostgreSQL

```bash
docker compose up -d
```

This runs PostgreSQL 17 and publishes it on host port **5544** (mapped to the container's 5432) to avoid clashing with a local Postgres on 5432.

### 3. Apply migrations & seed

```bash
npm run prisma:deploy   # or: npm run prisma:migrate  (creates a dev migration)
npm run db:seed
```

The seed creates two accounts (password `Password123!` for both):

| Role     | Email                     |
| -------- | ------------------------- |
| Admin    | `admin@storefront.dev`    |
| Customer | `customer@storefront.dev` |

...plus three categories and five products.

### 4. Run

```bash
npm run start:dev
```

- API base URL: `http://localhost:3000/api`
- Swagger UI: `http://localhost:3000/docs`

---

## API overview

All routes are prefixed with `/api`. Protected routes expect an `Authorization: Bearer <token>` header.

### Auth

| Method | Path             | Access | Description                       |
| ------ | ---------------- | ------ | --------------------------------- |
| POST   | `/auth/register` | Public | Register a customer, returns JWT  |
| POST   | `/auth/login`    | Public | Log in, returns JWT               |

### Users

| Method | Path         | Access | Description                |
| ------ | ------------ | ------ | -------------------------- |
| GET    | `/users/me`  | Auth   | Current user's profile     |
| GET    | `/users`     | Admin  | List users (paginated)     |
| GET    | `/users/:id` | Admin  | Get a user by id           |

### Categories

| Method | Path              | Access | Description        |
| ------ | ----------------- | ------ | ------------------ |
| GET    | `/categories`     | Public | List categories    |
| GET    | `/categories/:id` | Public | Get one category   |
| POST   | `/categories`     | Admin  | Create a category  |
| PATCH  | `/categories/:id` | Admin  | Update a category  |
| DELETE | `/categories/:id` | Admin  | Delete a category  |

### Products

| Method | Path            | Access | Description                                   |
| ------ | --------------- | ------ | --------------------------------------------- |
| GET    | `/products`     | Public | List with search / filter / sort / pagination |
| GET    | `/products/:id` | Public | Get one product                               |
| POST   | `/products`     | Admin  | Create a product                              |
| PATCH  | `/products/:id` | Admin  | Update a product                              |
| DELETE | `/products/:id` | Admin  | Delete a product                              |

Supported product query parameters: `page`, `limit`, `search`, `categoryId`, `minPrice`, `maxPrice`, `isActive`, `sortBy` (`name` | `priceCents` | `createdAt`), `sortOrder` (`asc` | `desc`).

### Orders

| Method | Path                 | Access        | Description                          |
| ------ | -------------------- | ------------- | ------------------------------------ |
| POST   | `/orders`            | Auth          | Place an order for the current user  |
| GET    | `/orders/me`         | Auth          | List the current user's orders       |
| GET    | `/orders`            | Admin         | List all orders                      |
| GET    | `/orders/:id`        | Owner / Admin | Get one order                        |
| PATCH  | `/orders/:id/status` | Admin         | Update order status                  |

### Example: place an order

```bash
# 1. Log in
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

The response includes the computed `totalCents` and the created line items; the product's stock is decremented atomically.

---

## Testing

```bash
npm test          # unit tests (no database required)
npm run test:e2e  # end-to-end tests (requires a running, migrated, seeded DB)
npm run test:cov  # coverage
```

Unit tests cover the auth flow and the order business rules (stock validation, duplicate-line merging, active-product checks) using an in-memory Prisma double. The e2e suite boots the full application and exercises health, the public catalogue and the register → login → profile flow.

---

## Scripts

| Script                  | Purpose                                    |
| ----------------------- | ------------------------------------------ |
| `npm run start:dev`     | Start with hot reload                      |
| `npm run build`         | Compile to `dist/`                         |
| `npm run start:prod`    | Run the compiled build                     |
| `npm run lint`          | ESLint (auto-fix)                          |
| `npm run format`        | Prettier                                   |
| `npm run prisma:migrate`| Create & apply a dev migration             |
| `npm run prisma:deploy` | Apply existing migrations (CI / prod)      |
| `npm run prisma:studio` | Open Prisma Studio                         |
| `npm run db:seed`       | Seed demo data                             |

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
└── seed.ts        # demo data
```

---

## Design notes

- **Money as integers.** Prices and totals are stored in minor units (cents) to avoid floating-point rounding.
- **Environment validation.** `src/config/env.validation.ts` validates required variables at boot, so misconfiguration fails fast with a clear message instead of surfacing later as a runtime error.
- **Prices captured on order.** `OrderItem.unitPriceCents` snapshots the price at purchase time so historical orders stay accurate when catalogue prices change.
- **Least-privilege reads.** Customers can only read their own orders; admin bypasses the ownership check.

---

## License

MIT — see [`package.json`](package.json). Built as a portfolio project.
