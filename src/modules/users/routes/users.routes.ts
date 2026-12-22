import express from 'express'
import {
    createUser,
    deleteUser,
    getAllUsers,
    getUserById,
    updateUser,
} from '../controllers/users.controller.ts'
import { validateCreateUser, validateListUsers, validateUpdateUser } from '../validations/user.validation.ts'
import { handleValidation, validateId } from '../../../shared/middlewares/validate.ts'

const userRouter = express.Router()

userRouter.get('/', validateListUsers, handleValidation, getAllUsers)
userRouter.get('/:id', validateId, handleValidation, getUserById)
userRouter.post('/', validateCreateUser, handleValidation, createUser)
userRouter.patch('/:id', validateId, validateUpdateUser, handleValidation, updateUser)
userRouter.delete('/:id', validateId, handleValidation, deleteUser)

export default userRouter
