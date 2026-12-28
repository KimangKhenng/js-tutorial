import type { Request, Response } from 'express'
import asyncHandler from 'express-async-handler'

import { userModel } from '../../modules/users/models/user.model.ts'
import { scopeOf } from '../authorization/access.ts'
import type { Action, Scope } from '../authorization/permissions.ts'
import { HttpError } from '../utils/http.ts'
import { verifyPassword } from '../utils/password.ts'
import { currentUser } from './auth.ts'

type IdParams = { id: string }
// An object with an owner. A shared category has none.
type Owned = { userId?: { toString(): string } | null }

// Only for routes behind requirePermission
export const accessScope = (res: Response) => res.locals.scope as Scope

// Only for routes behind requireOwnership
export const ownedObject = <T>(res: Response) => res.locals.object as T

// Reads hold the role's name: see the user model
export const isAdmin = (user: { role?: unknown }) =>
    (user.role as { name?: string } | null | undefined)?.name === 'admin'

// 403 unless the caller's role has the action. needsAny: the action makes no sense on "own" objects only.
export const requirePermission = (action: Action, { needsAny = false } = {}) =>
    asyncHandler(async (req, res, next) => {
        const scope = await scopeOf(currentUser(req).role, action)
        if (!scope || (needsAny && scope !== 'any')) throw new HttpError(403, 'Not allowed')
        res.locals.action = action
        res.locals.scope = scope
        next()
    })

// For /:id routes, after requirePermission: loads the object and checks the caller may use it.
// Another user's object is answered like a missing one, so ids cannot be probed.
// hasShared: an object without an owner can be read by everyone, and changed only with "any".
export const requireOwnership = (
    name: string,
    find: (id: string) => PromiseLike<Owned | null>,
    { hasShared = false } = {},
) =>
    asyncHandler<IdParams>(async (req, res, next) => {
        const object = await find(req.params.id)
        const notFound = new HttpError(404, `${name} not found`)
        if (!object) throw notFound
        if (accessScope(res) !== 'any' && object.userId?.toString() !== currentUser(req).id) {
            if (!hasShared || object.userId) throw notFound
            if (!String(res.locals.action).endsWith(':read')) throw new HttpError(403, 'Not allowed')
        }
        res.locals.object = object
        next()
    })

// For /:id routes of the users module, after requirePermission: the object is the account itself
export function requireOwnAccount(req: Request<IdParams>, res: Response, next: () => void) {
    if (accessScope(res) !== 'any' && currentUser(req).id !== req.params.id.toLowerCase()) {
        throw new HttpError(403, 'Not allowed')
    }
    next()
}

// For PATCH of an account: only its owner or an admin may set the password, whatever else a role allows
export function requirePasswordOwnerOrAdmin(req: Request<IdParams>, res: Response, next: () => void) {
    const user = currentUser(req)
    if (req.body?.password !== undefined && !isAdmin(user) && user.id !== req.params.id.toLowerCase()) {
        throw new HttpError(403, 'Not allowed')
    }
    next()
}

// For PATCH of your own account: a new password needs the current one, so a stolen access token is
// not enough to take the account over. Not asked of an admin setting someone else's password.
export const requireCurrentPassword = asyncHandler<IdParams>(async (req, res, next) => {
    const { password, currentPassword } = req.body ?? {}
    const { _id, id } = currentUser(req)
    if (password === undefined || id !== req.params.id.toLowerCase()) return next()
    // Also keeps a huge value from being hashed
    if (typeof currentPassword !== 'string' || currentPassword.length > 128) {
        throw new HttpError(400, 'Must provide currentPassword')
    }
    const { passwordHash } = await userModel.findById(_id).select('+passwordHash').orFail()
    if (!(await verifyPassword(currentPassword, String(passwordHash)))) {
        throw new HttpError(400, 'Current password is incorrect')
    }
    next()
})
