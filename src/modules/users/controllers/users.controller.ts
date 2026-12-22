import asyncHandler from 'express-async-handler'
import { userModel, type User } from '../../users/models/user.model.ts'
import { HttpError, paginateOptions, pick, sendData, sendPage } from '../../../shared/utils/http.ts'
import { hashPassword } from '../../../shared/utils/password.ts'

type IdParams = { id: string }

// "role" is left out on purpose: without login, anyone could make themselves admin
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

async function userInput(body: { password?: string } | undefined) {
    const input = pick<User>(body, FIELDS)
    if (body?.password !== undefined) {
        input.passwordHash = await hashPassword(body.password)
    }
    return input
}

// ?role=user&isActive=true
export const getAllUsers = asyncHandler(async (req, res) => {
    const { role, isActive } = req.query
    const filter: Record<string, string | boolean> = {}
    if (typeof role === 'string') filter.role = role
    if (isActive !== undefined) filter.isActive = isActive === 'true'
    sendPage(res, await userModel.paginate(filter, paginateOptions(req.query)))
})

export const getUserById = asyncHandler<IdParams>(async (req, res) => {
    sendData(res, await findUser(req.params.id))
})

export const createUser = asyncHandler(async (req, res) => {
    sendData(res, await userModel.create(await userInput(req.body)), 201)
})

export const updateUser = asyncHandler<IdParams>(async (req, res) => {
    const user = await findUser(req.params.id)
    user.set(await userInput(req.body))
    await user.save()
    sendData(res, user)
})

export const deleteUser = asyncHandler<IdParams>(async (req, res) => {
    const user = await findUser(req.params.id)
    await user.deleteOne()
    res.json({ success: true, message: 'User deleted' })
})
