// The actions the code checks, and the roles a new database starts with.
// Which role has which action is read from the database: see access.ts.

export const ACTIONS = {
    'transaction:create': 'Record a transaction',
    'transaction:read': 'View and list transactions',
    'transaction:update': 'Change a transaction',
    'transaction:delete': 'Delete a transaction',
    'category:create': 'Add a category: personal with "own", shared with "any"',
    'category:read': 'View and list categories',
    'category:update': 'Rename a category',
    'category:delete': 'Delete a category',
    'user:list': 'List all users (needs "any")',
    'user:create': 'Add a user (needs "any")',
    'user:read': 'View an account',
    'user:update': 'Change an account',
    'user:delete': 'Delete an account',
} as const

export type Action = keyof typeof ACTIONS

// "own": only the caller's objects. "any": everyone's.
export const SCOPES = ['own', 'any'] as const
export type Scope = (typeof SCOPES)[number]

const grant = (scope: Scope, actions: Action[]) => actions.map((permission) => ({ permission, scope }))

const OWN_DATA: Action[] = [
    'transaction:create',
    'transaction:read',
    'transaction:update',
    'transaction:delete',
    'category:create',
    'category:read',
    'category:update',
    'category:delete',
    'user:read',
    'user:update',
    'user:delete',
]

export const DEFAULT_ROLES = [
    { name: 'user', description: 'Manages their own data', permissions: grant('own', OWN_DATA) },
    {
        name: 'admin',
        description: 'Full access to everything',
        permissions: grant('any', Object.keys(ACTIONS) as Action[]),
    },
]
