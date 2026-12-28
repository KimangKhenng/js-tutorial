# Expense Tracker API

Express 5 + Mongoose, TypeScript (ES modules), pnpm, Node 22.18 or newer.

Node runs the `.ts` files directly by stripping the types, so there is no build step. That means:
imports name the file as it is (`./app.ts`), type imports are marked `type`, and syntax that needs
compiling (`enum`, `namespace`, constructor parameter properties) is not allowed. `tsc` only checks types.

## Definition of done (mandatory)

**Every new feature, bug fix or refactor must follow the guardrails below and ship with tests.
A task is not finished until `pnpm check` passes.** Run it yourself and report the real result.

1. Before coding, read a similar module in `src/modules/` and follow its shape.
2. Write the code **and its tests in the same change**:
   - **Unit** (`tests/unit/`): helpers, validation rules, models. No database, no HTTP.
   - **Integration** (`tests/integration/<module>.test.ts`): every new or changed route, with
     supertest. Cover success, invalid input (400) and a missing record (404).
   - **End to end** (`tests/e2e/`): every new user-facing flow, against the real running server.
3. For a new or changed route, update the module's `.routes.yaml` and `.model.yaml`.
4. A bug fix starts with a test that fails because of the bug.
5. Run `pnpm check` and fix every failure. Then say what you tested.

## Guardrails

Never:

- Weaken a check to get it to pass: no lowering coverage thresholds, no `eslint-disable`, no `@ts-ignore` or `any`,
  no `.skip` or `.only`, no deleting or loosening a test that still describes wanted behaviour,
  no `--no-verify`. If a rule really is wrong, ask the user first.
- Write `req.body` to the database directly. Use `pick(req.body, FIELDS)`.
- Let a client set `role`, `passwordHash`, `_id` or timestamps.
- Return or log a password or password hash.
- Send internal error details to a client. Throw `HttpError(status, message)`; `errorHandler`
  turns everything else into a generic 500.
- Edit `.env`, or point tests or `pnpm seed --reset` at a database with real data.
- Add a dependency without saying why.

Ask before changing an existing API path or response shape. The `transcations` spelling is part
of the public API and file names; keep it unless the user asks to rename it.

## Commands

| Command                 | What it does                                           |
| ----------------------- | ------------------------------------------------------ |
| `pnpm dev`              | Run the server with reload (needs MongoDB, see `.env`) |
| `pnpm check`            | **Format check, lint, type check, tests + coverage**   |
| `pnpm format`           | Fix formatting (Prettier)                              |
| `pnpm lint:fix`         | Fix what ESLint can fix                                |
| `pnpm typecheck`        | Check types with `tsc`                                 |
| `pnpm test:unit`        | Unit tests                                             |
| `pnpm test:integration` | Integration tests                                      |
| `pnpm test:e2e`         | End to end tests                                       |
| `pnpm test:watch`       | Re-run tests while editing                             |

Tests start their own in-memory MongoDB (downloaded on the first run), so they never need or
touch the development database.

## How a module is laid out

```
src/modules/<name>/
  routes/<name>.routes.ts        URL -> validation -> handleValidation -> controller
  routes/<name>.routes.yaml      OpenAPI for those routes
  controllers/<name>.controller.ts
  models/<name>.model.ts         Mongoose schema, with mongoose-paginate-v2
  models/<name>.model.yaml       OpenAPI schemas
  validations/<name>.validation.ts
```

- Mount the router in `src/app.ts` as `app.use('/api/<name>', <name>Router)`, one line each.
- Shared helpers are in `src/shared/`: `sendData`, `sendPage`, `paginateOptions`, `pick`,
  `HttpError`, `forUpdate`, `requiredString`, `validateId`, `validateList`, `queryOneOf`.
  Use them before writing new ones.
- Every protected route checks `requirePermission(action)`; a `/:id` route also checks ownership
  (`requireOwnership` or `requireOwnAccount`), and a list filters by owner when `accessScope` is
  `own`. Roles live in the database; new actions go in `src/shared/authorization/permissions.ts`.
- Every `/:id` route uses `validateId`, and every list route checks its query with `validateList`.
  Controllers read the query without checking it again.
- Wrap every route handler in `asyncHandler` (`express-async-handler`). It passes errors to
  `errorHandler`, so controllers need no `try/catch`.
- Only `errorHandler` writes error responses. Everywhere else, throw `HttpError`.

## What enforces this

| Where                                     | What happens                                             |
| ----------------------------------------- | -------------------------------------------------------- |
| `.claude/settings.json`, after each edit  | Formats and lints the file                               |
| `.claude/settings.json`, before finishing | Runs `pnpm check` if code changed                        |
| `.githooks/pre-commit`                    | Runs `pnpm check` before a commit                        |
| `.github/workflows/ci.yml`                | Runs `pnpm check` on pull requests and pushes to master  |
| `vitest.config.ts`                        | Fails if any one file is under the coverage thresholds   |
| `tests/integration/project-rules.test.ts` | Fails on an undocumented route or a module without tests |
| `eslint.config.js`                        | Fails on raw `req.body` writes and focused tests         |
