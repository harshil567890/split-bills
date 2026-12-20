# Split Bills

**Assessment ID INT-03 · jStack Full Stack Intern Assignment**

Create a group, split shared expenses equally, and see what each person owes or should get back. Group members can record settlements and use suggested payments to clear balances.

[Open the live demo](https://split-bills-phi.vercel.app)

## Run locally

Use Node.js 22.22 or newer and npm. The project uses React, Vite, Express, and TypeScript. Local development uses PostgreSQL via PGlite, an embedded build that saves data to `.data/postgres`. The Vercel deployment uses hosted PostgreSQL from Neon. [PGlite documentation](https://pglite.dev/docs/) · [Neon on Vercel](https://vercel.com/marketplace/neon)

```sh
npm ci
node --input-type=module -e "import { randomBytes } from 'node:crypto'; import { writeFileSync } from 'node:fs'; writeFileSync('.env', 'JWT_SECRET=' + randomBytes(32).toString('hex') + '\n', { flag: 'wx' })"
npm run db:seed
npm run dev
```

Open [the web app](http://127.0.0.1:5173). The development API listens at [127.0.0.1:3000](http://127.0.0.1:3000) and Vite proxies browser requests through `/api`.

The second command creates `.env` once and refuses to overwrite it. If you already have one, keep it and check that it has a strong random `JWT_SECRET`. See `.env.example` for `PORT` and `DB_PATH`. Leave `DATABASE_URL` unset to use local PGlite. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

To use separate terminals, run `npm run dev:api` and `npm run dev:web` from the project root. To verify and run the compiled project, stop the development server and run the following.

```sh
npm test
npm run typecheck
npm run build
npm start
```

The compiled app and API are served together at [127.0.0.1:3000](http://127.0.0.1:3000). Local API startup applies the schema and adds any missing demo users. Run `npm run db:seed` with the API stopped if you want to initialize PGlite separately. Run only one process per PGlite data directory.

## Deploy to Vercel

1. Import the repository into Vercel. The included configuration builds the React app, serves browser route reloads, and sends `/api/*` to the Express function.
2. Connect a Neon database to the project's Production environment. Set `DATABASE_URL` to its pooled connection string and set `JWT_SECRET` to a separate random value of at least 32 characters in Vercel. Keep these values out of Git.
3. Load the production `DATABASE_URL` into your shell for the seed command. Run `npm run db:seed:hosted` before the first deployment. The command creates the schema and inserts any missing demo users. Vercel functions use the existing schema on each request.
4. Deploy and check `/api/health`. Sign in with a demo user, create a group, and verify that an expense still appears after reloading the group page. The hosted database starts with the three demo accounts. Local groups and expenses stay in the local database.

## Demo accounts

| Name | Email | Demo password |
| --- | --- | --- |
| Amit | `amit@example.test` | `demo-split-123` |
| Neha | `neha@example.test` | `demo-split-123` |
| Riya | `riya@example.test` | `demo-split-123` |

On the sign-in page, select a demo name to fill in its credentials. The seed script stores bcrypt password hashes. The API issues a JWT valid for two hours, and the browser keeps the session in tab storage until sign-out or expiry.

## API

Send `Authorization: Bearer <token>` for all endpoints except login. Use `Content-Type: application/json` for request bodies. All API amounts and balances use integer paise.

| Method and path | JSON body | Result |
| --- | --- | --- |
| `GET /health` | | Checks API and database connectivity |
| `POST /auth/login` | `{ "email": "amit@example.test", "password": "demo-split-123" }` | JWT, public user, and session expiry |
| `GET /users` | | IDs and names for the member picker |
| `POST /groups` | `{ "name": "Goa Trip", "memberIds": ["neha", "riya"] }` | Group summary. The creator is included automatically. |
| `GET /groups` | | Groups the signed-in user belongs to |
| `GET /groups/:id` | | Members, signed balances, expenses and settlements newest first, and suggested payments |
| `POST /groups/:id/expenses` | `{ "description": "Dinner", "amount": 90000, "paidBy": "amit" }` | Saved expense and each member's share |
| `POST /groups/:id/settlements` | `{ "from": "neha", "to": "amit", "amount": 30000 }` | Saved settlement |

The health endpoint and login are public. Group reads and writes require membership. Validation errors return `400`, authentication failures return `401`, access to a group without membership returns `403`, and missing groups return `404`. Error responses use `{ "message": "..." }`.

## Assignment questions

**How do you handle a remainder when splitting an amount?**

Divide the integer amount by the member count, round down, and give the first members in ascending user-ID order one extra paise each until the remainder is used. Splitting ₹100.00 across three members gives 3,334, 3,333, and 3,333 paise. Exact totals matter because the payer is credited the full recorded amount. The debits must match that credit so the group never gains or loses a paise.

**Do you store balances or calculate them?**

The database stores each expense with its allocated shares and stores settlements as separate records. The API derives balances from these records on every group read. It credits the payer for the expense, debits every participant for their share, credits the sender for a settlement, and debits its recipient. Recomputing avoids synchronizing a second copy of the balances with every write. Reads get more expensive as a group’s history grows.

## Assumptions and scope

- Group members stay fixed after creation. Group names may repeat. Any member can log an expense or a settlement for group members.
- Expenses range from ₹1.00 to ₹1,00,000.00. A settlement can range from ₹0.01 to ₹1,00,000.00. Settlements record transfers that actually happened, so a group member can record a transfer that exceeds a current suggested amount. Suggestions simply reflect the resulting balances.
- Payment suggestions are deterministic and recomputed on read. They become recorded settlements only when a member submits the form.
- All required features and the four bonuses are implemented. Possible follow-up work includes paginating the expense history and editing expenses with an audit trail.

## Code walkthrough

| File | What to review |
| --- | --- |
| [server/app.ts](server/app.ts) | REST routes, JWT checks, validation, group membership, and group totals |
| [server/db.ts](server/db.ts) | PostgreSQL schema and constraints, and repeatable demo-user setup |
| [server/postgres.ts](server/postgres.ts) | Hosted connection pool and transaction handling |
| [server/money.ts](server/money.ts) | Equal splits, balance calculation, and suggested payments |
| [client/api.ts](client/api.ts) | JSON requests, decimal-string conversion to paise, and INR display |
| [client/Groups.tsx](client/Groups.tsx) and [client/Group.tsx](client/Group.tsx) | Group creation, expense entry, settlements, and feedback states |

`npm test` runs the money and rupee conversion tests and a live HTTP integration test against an isolated on-disk database. The HTTP test checks membership permissions, amount boundaries, split remainders, ordering, and persistence after reopening the database.
