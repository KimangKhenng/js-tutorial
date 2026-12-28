# Object-based access control (OBAC)

Status: **built**. Every action on a user, category or transaction is allowed only if the caller's
role has that action, and, for a single object, only if the object is the caller's own or the role
may act on any object.

## Roles and permissions are in the database

The server reads the caller's role on every request, so a change applies at once, with no restart.

`permissions`: the catalogue of actions. Each name is stored here only.

```json
{ "name": "transaction:read", "description": "View and list transactions" }
```

`roles`: each grant refers to a permission by its `_id`.

```json
{
  "name": "auditor",
  "description": "Reads all transactions",
  "permissions": [{ "permission": { "$oid": "665f1c2e8a1b2c3d4e5f6a7b" }, "scope": "any" }]
}
```

`scope` is `own` (only the caller's objects) or `any` (everyone's).

`users.role` holds the `_id` of one role. API responses still show the role's name.

The server adds any missing default permission or role when it starts. It never changes one that
exists, so your edits survive a restart.

## Default roles

| Action               | `user`         | `admin` |
| -------------------- | -------------- | ------- |
| `transaction:create` | own            | any     |
| `transaction:read`   | own            | any     |
| `transaction:update` | own            | any     |
| `transaction:delete` | own            | any     |
| `category:create`    | own            | any     |
| `category:read`      | own and shared | any     |
| `category:update`    | own            | any     |
| `category:delete`    | own            | any     |
| `user:list`          | -              | any     |
| `user:create`        | -              | any     |
| `user:read`          | own            | any     |
| `user:update`        | own            | any     |
| `user:delete`        | own            | any     |

A role or action that is not listed is refused. `user:list` and `user:create` only work with `any`.

## Ownership

- Transactions have `userId`, always the user who created them.
- A category with a `userId` is personal. Without one it is shared. `category:create` on `own`
  makes a personal category, on `any` a shared one.
- A transaction can only use a shared category or one of its owner's.
- Deleting a user also deletes their sessions, transactions and personal categories.

## Admin accounts

Whatever permissions another role has:

- Only an `admin` can change, deactivate or delete an admin's account (403).
- The last active admin cannot be deactivated or deleted (400), not even by two admins removing
  each other at the same moment.

"Admin" means the role named `admin`.

## Passwords

Only the account's owner or an admin can change a password. A role with `user:update` on `any` can
change the rest of an account, but gets 403 if it sends `password`.

To change your own password you must also send `currentPassword`, admins included (400 if it is
missing or wrong). An admin setting someone else's password does not need it.

## What a refused request gets

| Case                                            | Answer               |
| ----------------------------------------------- | -------------------- |
| No token, or a bad one                          | 401                  |
| Role does not have the action                   | 403 `Not allowed`    |
| Another user's transaction or personal category | 404, same as missing |
| Changing a shared category with only `own`      | 403                  |
| Another user's account                          | 403                  |

## Where the code is

- `src/shared/authorization/`: action list, default roles, the two models, `scopeOf`.
- `src/shared/middlewares/authorize.ts`: `requirePermission`, `requireOwnership`,
  `requireOwnAccount`.
- Tests: `tests/e2e/authorization.test.ts` (attacks on the running server; a test passes when the
  attack fails), `tests/integration/authorization.test.ts`, `tests/unit/authorization.test.ts`.

## For the super admin project

- It can add roles, change which permissions a role has, and set `users.role`.
- Save `users.role` and a grant's `permission` as ObjectIds, not as text.
- Roles can be renamed and their users follow. Keep the names `user` and `admin`: new accounts get
  `user` by name, and a restart adds either one again if it is missing.
- Do not rename or delete a permission that the code checks. Roles keep pointing at the same
  document, so the action is then refused for everyone. A restart adds the permission again under a
  new `_id`, which existing roles do not have.
- A **new** action (say `report:export`) also needs code here that checks it. Adding only the
  database record does nothing.
- The admin account rules above are enforced by this server only. The management project writes to
  the database directly, so it must apply them too.
- This server does not stop anyone removing permissions from `admin`, or deleting a role that
  users still have. Those users are then refused everything, and their `role` shows as `null`. The
  management project should guard against that. A recreated role has a new `_id`, so users of the
  deleted one must be given it again.
- It needs write access to this database, or an API, which this server does not have yet.

## Not included

- Routes to manage roles and permissions, or to change a user's role.
- A `super_admin` role.
- Sharing one object with another user.
- An audit log of refused requests.
