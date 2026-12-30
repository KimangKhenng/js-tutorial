import mongoose, { type HydratedDocument } from 'mongoose'
import asyncHandler from 'express-async-handler'
import { sessionModel } from '../../auth/models/session.model.ts'
import { categoryModel } from '../../categories/models/category.model.ts'
import { transcationModel } from '../../transcations/models/transcation.model.ts'
import { roleModel } from '../../../shared/authorization/role.model.ts'
import { currentUser } from '../../../shared/middlewares/auth.ts'
import { isAdmin } from '../../../shared/middlewares/authorize.ts'
import { userModel, type User } from '../../users/models/user.model.ts'
import { HttpError, paginateOptions, pick, sendData, sendPage } from '../../../shared/utils/http.ts'
import { hashPassword } from '../../../shared/utils/password.ts'

type IdParams = { id: string }

// "role" is left out on purpose: a user must not be able to make themselves admin
const FIELDS = [
    'username',
    'email',
    'firstName',
    'lastName',
    'dateOfBirth',
    'phoneNumber',
    'address',
    'isActive',
] as const

async function findUser(id: string) {
    const user = await userModel.findById(id)
    if (!user) throw new HttpError(404, 'User not found')
    return user
}

// An admin's account may only be changed by an admin, whatever permissions another role has
async function findUserToChange(id: string, caller: { role?: unknown }) {
    const user = await findUser(id)
    if (isAdmin(user) && !isAdmin(caller)) throw new HttpError(403, 'Not allowed')
    return user
}

// Runs a change that takes an account out of use. An active admin is deactivated before the others
// are counted, so two admins removing each other at the same moment cannot both succeed.
async function keepingAnAdmin(user: HydratedDocument<User>, change: () => Promise<unknown>) {
    if (!isAdmin(user) || !user.isActive) return change()
    const setActive = (isActive: boolean) =>
        userModel.updateOne({ _id: user._id }, { isActive }, { timestamps: false })
    await setActive(false)
    try {
        if (!(await userModel.exists({ role: user.role, isActive: true }))) {
            throw new HttpError(400, 'Cannot remove the last active admin')
        }
        await change()
    } catch (error) {
        await setActive(true)
        throw error
    }
}

async function userInput(body: { password?: string } | undefined) {
    const input = pick<User>(body, FIELDS)
    if (body?.password !== undefined) {
        input.passwordHash = await hashPassword(body.password)
    }
    return input
}

// Also used by register. Every new account starts with the "user" role: a client cannot choose it.
export async function createAccount(body: { password?: string } | undefined) {
    const { _id: role } = await roleModel.findOne({ name: 'user' }).orFail()
    const user = await userModel.create({ ...(await userInput(body)), role })
    // For the response, which names the role
    await user.populate('role', 'name')
    return user
}

// ?role=user&isActive=true
export const getAllUsers = asyncHandler(async (req, res) => {
    const { role, isActive } = req.query
    const filter: Record<string, unknown> = {}
    // Users hold the role's id. An unknown name matches nobody.
    if (typeof role === 'string')
        filter.role = mongoose.trusted({ $in: await roleModel.find({ name: role }).distinct('_id') })
    if (isActive !== undefined) filter.isActive = isActive === 'true'
    sendPage(res, await userModel.paginate(filter, paginateOptions(req.query)))
})

export const getUserById = asyncHandler<IdParams>(async (req, res) => {
    sendData(res, await findUser(req.params.id))
})

export const createUser = asyncHandler(async (req, res) => {
    sendData(res, await createAccount(req.body), 201)
})

export const updateUser = asyncHandler<IdParams>(async (req, res) => {
    const user = await findUserToChange(req.params.id, currentUser(req))
    const input = await userInput(req.body)
    const save = () => {
        user.set(input)
        return user.save()
    }
    if (input.isActive === false) await keepingAnAdmin(user, save)
    else await save()
    // A new password or a deactivation logs the account out everywhere
    if (input.passwordHash || input.isActive === false) {
        await sessionModel.deleteMany({ userId: user._id })
    }
    sendData(res, user)
})

export const deleteUser = asyncHandler<IdParams>(async (req, res) => {
    const user = await findUserToChange(req.params.id, currentUser(req))
    await keepingAnAdmin(user, () => user.deleteOne())
    // Everything the account owns goes with it
    await Promise.all([
        sessionModel.deleteMany({ userId: user._id }),
        transcationModel.deleteMany({ userId: user._id }),
        categoryModel.deleteMany({ userId: user._id }),
    ])
    res.json({ success: true, message: 'User deleted' })
})
