import express from 'express'
import {
    createUser,
    deleteUser,
    getAllUsers,
    getUserById,
    updateUser,
} from '../controllers/users.controller.ts'
import { validateCreateUser, validateListUsers, validateUpdateUser } from '../validations/user.validation.ts'
import { requireAuth } from '../../../shared/middlewares/auth.ts'
import {
    requireCurrentPassword,
    requireOwnAccount,
    requirePasswordOwnerOrAdmin,
    requirePermission,
} from '../../../shared/middlewares/authorize.ts'
import { handleValidation, validateId } from '../../../shared/middlewares/validate.ts'

const userRouter = express.Router()

userRouter.use(requireAuth)

userRouter.get(
    '/',
    requirePermission('user:list', { needsAny: true }),
    validateListUsers,
    handleValidation,
    getAllUsers,
)
userRouter.get(
    '/:id',
    requirePermission('user:read'),
    validateId,
    handleValidation,
    requireOwnAccount,
    getUserById,
)
userRouter.post(
    '/',
    requirePermission('user:create', { needsAny: true }),
    validateCreateUser,
    handleValidation,
    createUser,
)
userRouter.patch(
    '/:id',
    requirePermission('user:update'),
    validateId,
    handleValidation,
    requireOwnAccount,
    requirePasswordOwnerOrAdmin,
    validateUpdateUser,
    handleValidation,
    requireCurrentPassword,
    updateUser,
)
userRouter.delete(
    '/:id',
    requirePermission('user:delete'),
    validateId,
    handleValidation,
    requireOwnAccount,
    deleteUser,
)

export default userRouter
