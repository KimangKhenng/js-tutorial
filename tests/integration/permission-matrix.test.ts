// Every protected route, for every kind of caller and owner.
// The expected answers are written out here, not read from the code, so a wrong role or route fails.
import { describe, expect, it } from 'vitest'

import { openapiSpec } from '../../src/docs/swagger.ts'
import { ACTIONS, type Action } from '../../src/shared/authorization/permissions.ts'
import { useTestDatabase } from '../helpers/database.ts'
import { accountWith, buildWorld, call, snapshot, type Method } from '../helpers/world.ts'

useTestDatabase()

type World = Awaited<ReturnType<typeof buildWorld>>
// Whose object a request is aimed at. "own" is alice's, also when the admin is the caller.
type Target = 'own' | 'other' | 'shared' | 'missing'

interface Route {
    name: string
    action: Action
    method: Method
    url: (world: World, target: Target) => string
    body?: (world: World) => object
    // What a default "user" and a default "admin" get, per target
    user: Partial<Record<Target, number>>
    admin: Partial<Record<Target, number>>
}

const missing = '665f1c2e8a1b2c3d4e5f6a7b'
const pickId = (target: Target, own: string, other: string, shared = missing) =>
    ({ own, other, shared, missing })[target]

const tx = (w: World, t: Target) => `/api/transcations/${pickId(t, w.alice.tx, w.bob.tx)}`
const category = (w: World, t: Target) =>
    `/api/categories/${pickId(t, w.alice.category, w.bob.category, w.shared.category)}`
// A category without transactions, which may be deleted
const spare = (w: World, t: Target) =>
    `/api/categories/${pickId(t, w.alice.spare, w.bob.spare, w.shared.spare)}`
const account = (w: World, t: Target) => `/api/users/${pickId(t, w.alice.user.id, w.bob.user.id)}`

const newTransaction = (w: World) => ({
    description: 'Taxi',
    amount: 5,
    type: 'expense',
    categoryId: w.shared.category,
})
const newUser = () => ({
    username: 'new_user',
    email: 'new@example.com',
    password: 'password123',
    firstName: 'New',
    lastName: 'User',
})

const ownOnly = { own: 200, other: 404, missing: 404 }
const everything = { own: 200, other: 200, missing: 404 }
const ownAccount = { own: 200, other: 403, missing: 403 }

const ROUTES: Route[] = [
    {
        name: 'list transactions',
        action: 'transaction:read',
        method: 'get',
        url: () => '/api/transcations',
        user: { own: 200 },
        admin: { own: 200 },
    },
    {
        name: 'get a transaction',
        action: 'transaction:read',
        method: 'get',
        url: tx,
        user: ownOnly,
        admin: everything,
    },
    {
        name: 'create a transaction',
        action: 'transaction:create',
        method: 'post',
        url: () => '/api/transcations',
        body: newTransaction,
        user: { own: 201 },
        admin: { own: 201 },
    },
    {
        name: 'update a transaction',
        action: 'transaction:update',
        method: 'patch',
        url: tx,
        body: () => ({ amount: 999 }),
        user: ownOnly,
        admin: everything,
    },
    {
        name: 'delete a transaction',
        action: 'transaction:delete',
        method: 'delete',
        url: tx,
        user: ownOnly,
        admin: everything,
    },
    {
        name: 'list categories',
        action: 'category:read',
        method: 'get',
        url: () => '/api/categories',
        user: { own: 200 },
        admin: { own: 200 },
    },
    {
        name: 'get a category',
        action: 'category:read',
        method: 'get',
        url: category,
        user: { ...ownOnly, shared: 200 },
        admin: { ...everything, shared: 200 },
    },
    {
        name: 'create a category',
        action: 'category:create',
        method: 'post',
        url: () => '/api/categories',
        body: () => ({ name: 'New' }),
        user: { own: 201 },
        admin: { own: 201 },
    },
    {
        name: 'rename a category',
        action: 'category:update',
        method: 'patch',
        url: category,
        body: () => ({ name: 'Taken' }),
        user: { ...ownOnly, shared: 403 },
        admin: { ...everything, shared: 200 },
    },
    {
        name: 'delete a category',
        action: 'category:delete',
        method: 'delete',
        url: spare,
        user: { ...ownOnly, shared: 403 },
        admin: { ...everything, shared: 200 },
    },
    {
        name: 'list users',
        action: 'user:list',
        method: 'get',
        url: () => '/api/users',
        user: { own: 403 },
        admin: { own: 200 },
    },
    {
        name: 'create a user',
        action: 'user:create',
        method: 'post',
        url: () => '/api/users',
        body: newUser,
        user: { own: 403 },
        admin: { own: 201 },
    },
    {
        name: 'get an account',
        action: 'user:read',
        method: 'get',
        url: account,
        user: ownAccount,
        admin: everything,
    },
    {
        name: 'update an account',
        action: 'user:update',
        method: 'patch',
        url: account,
        body: () => ({ firstName: 'Changed' }),
        user: ownAccount,
        admin: everything,
    },
    {
        name: 'delete an account',
        action: 'user:delete',
        method: 'delete',
        url: account,
        user: ownAccount,
        admin: everything,
    },
]

const send = (world: World, route: Route, as: { auth: string } | undefined, target: Target) =>
    call(as, route.method, route.url(world, target), route.body?.(world))

// The status, and whether anything stored is different afterwards
async function attempt(...args: Parameters<typeof send>) {
    const before = await snapshot()
    const { status } = await send(...args)
    return { status, changed: (await snapshot()) !== before }
}

const cases = (role: 'user' | 'admin') =>
    ROUTES.flatMap((route) =>
        Object.entries(route[role]).map(
            ([target, status]) => [route.name, target as Target, status, route] as const,
        ),
    )

describe('the matrix itself', () => {
    it('has every route that needs a permission, so a new route cannot be left out', () => {
        const documented = Object.entries(openapiSpec.paths)
            .filter(([path]) => /^\/api\/(transcations|categories|users)/.test(path))
            .flatMap(([, operations]) => Object.keys(operations).filter((key) => key !== 'parameters'))
        expect(ROUTES).toHaveLength(documented.length)
    })

    it('uses every action', () => {
        expect([...new Set(ROUTES.map((route) => route.action))].toSorted()).toEqual(
            Object.keys(ACTIONS).toSorted(),
        )
    })
})

describe.each(['user', 'admin'] as const)('a default %s', (role) => {
    it.each(cases(role))('%s, %s object: %i', async (_name, target, status, route) => {
        const world = await buildWorld()
        const as = role === 'user' ? world.alice : world.admin

        // Only a successful write may change anything
        const changed = status < 400 && route.method !== 'get'
        expect(await attempt(world, route, as, target)).toEqual({ status, changed })
    })
})

describe.each(ROUTES)('$name', (route) => {
    const targets = ['own', 'other', 'shared', 'missing'] as const

    it('answers a visitor 401 and changes nothing', async () => {
        const world = await buildWorld()
        for (const target of targets) {
            expect(await attempt(world, route, undefined, target)).toEqual({ status: 401, changed: false })
        }
    })

    it('answers a role without permissions 403, whatever the target', async () => {
        const world = await buildWorld()
        const nobody = await accountWith('nobody')
        for (const target of targets) {
            expect(await attempt(world, route, nobody, target)).toEqual({ status: 403, changed: false })
        }
    })
})

// Only one action each, on "any": shows that every route asks for its own action and no other
describe.each(Object.keys(ACTIONS) as Action[])('a role with only %s', (action) => {
    it('can use the routes of that action, and no others', async () => {
        const world = await buildWorld()
        const caller = await accountWith('single', [action], 'any')
        // Delete last: it removes what the other routes of the action need
        for (const route of ROUTES) {
            const { status } = await send(world, route, caller, 'other')
            const allowed = status >= 200 && status < 300
            expect({ route: route.name, allowed, status: allowed ? 'ok' : status }).toEqual({
                route: route.name,
                allowed: route.action === action,
                status: route.action === action ? 'ok' : 403,
            })
        }
    })

    // The same answers as a default user, who has every one of these actions on "own"
    it('reaches nobody else’s data when it is only on "own"', async () => {
        const world = await buildWorld()
        const caller = await accountWith('single', [action])
        for (const route of ROUTES) {
            const before = await snapshot()
            const res = await send(world, route, caller, 'other')
            const expected = route.action === action ? (route.user.other ?? route.user.own) : 403
            expect([route.name, res.status]).toEqual([route.name, expected])

            // A list holds nothing that belongs to someone else
            const listed: { userId?: string }[] = Array.isArray(res.body.data) ? res.body.data : []
            expect(listed.filter((item) => item.userId && item.userId !== caller.user.id)).toEqual([])
            // Creating makes the caller's own object; everything else leaves the data alone
            const made = res.status === 201
            expect({
                owner: made ? res.body.data.userId : caller.user.id,
                changed: (await snapshot()) !== before,
            }).toEqual({ owner: caller.user.id, changed: made })
        }
    })
})
