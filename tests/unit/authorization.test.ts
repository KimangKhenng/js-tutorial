import type { Request, Response } from 'express'
import mongoose from 'mongoose'
import { describe, expect, it, vi } from 'vitest'

import { permissionModel } from '../../src/shared/authorization/permission.model.ts'
import { ACTIONS, DEFAULT_ROLES } from '../../src/shared/authorization/permissions.ts'
import { roleModel } from '../../src/shared/authorization/role.model.ts'
import { requireOwnAccount } from '../../src/shared/middlewares/authorize.ts'

const grantsOf = (name: string) =>
    Object.fromEntries(
        DEFAULT_ROLES.find((role) => role.name === name)!.permissions.map((g) => [g.permission, g.scope]),
    )

describe('default roles', () => {
    it('gives an admin every action on everything', () => {
        expect(grantsOf('admin')).toEqual(
            Object.fromEntries(Object.keys(ACTIONS).map((action) => [action, 'any'])),
        )
    })

    it('gives a user only their own data, and no user management', () => {
        const grants = grantsOf('user')
        expect(new Set(Object.values(grants))).toEqual(new Set(['own']))
        expect(grants).not.toHaveProperty('user:list')
        expect(grants).not.toHaveProperty('user:create')
    })

    it('are valid documents', async () => {
        for (const role of DEFAULT_ROLES) {
            // ensureDefaultAccess swaps each name for the id of that permission
            const permissions = role.permissions.map(({ permission, scope }) => {
                expect(ACTIONS).toHaveProperty([permission])
                return { permission: new mongoose.Types.ObjectId(), scope }
            })
            await expect(new roleModel({ ...role, permissions }).validate()).resolves.toBeUndefined()
        }
        for (const [name, description] of Object.entries(ACTIONS)) {
            await expect(new permissionModel({ name, description }).validate()).resolves.toBeUndefined()
        }
    })
})

describe('role and permission models', () => {
    it.each([
        [{}, 'name'],
        [{ name: 'two words' }, 'name'],
        [
            { name: 'x', permissions: [{ permission: new mongoose.Types.ObjectId(), scope: 'all' }] },
            'permissions.0.scope',
        ],
        [{ name: 'x', permissions: [{ permission: 'user:read', scope: 'own' }] }, 'permissions.0.permission'],
        [{ name: 'x', permissions: [{ scope: 'own' }] }, 'permissions.0.permission'],
    ])('refuses the role %j', async (role, field) => {
        await expect(new roleModel(role).validate()).rejects.toThrow(field)
    })

    it.each(['', 'transaction', 'Transaction Read'])('refuses the permission "%s"', async (name) => {
        await expect(new permissionModel({ name }).validate()).rejects.toThrow('name')
    })
})

describe('requireOwnAccount', () => {
    const run = (scope: 'own' | 'any', id: string) => {
        const next = vi.fn()
        const req = { user: { id: 'abc' }, params: { id } } as unknown as Request<{ id: string }>
        requireOwnAccount(req, { locals: { scope } } as unknown as Response, next)
        return next
    }

    it('lets a caller reach their own account, or any with "any"', () => {
        expect(run('own', 'ABC')).toHaveBeenCalled()
        expect(run('any', 'def')).toHaveBeenCalled()
    })

    it('stops a caller at another account', () => {
        expect(() => run('own', 'def')).toThrow('Not allowed')
    })
})
