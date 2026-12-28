import cookieParser from 'cookie-parser'
import express from 'express'
import { getMe, login, logout, refresh, register } from '../controllers/auth.controller.ts'
import { validateLogin } from '../validations/auth.validation.ts'
import { validateCreateUser } from '../../users/validations/user.validation.ts'
import { readRefreshToken, requireAuth, requireRefreshToken } from '../../../shared/middlewares/auth.ts'
import { handleValidation } from '../../../shared/middlewares/validate.ts'

const authRouter = express.Router()

// Only the auth routes read cookies
authRouter.use(cookieParser())

authRouter.post('/register', validateCreateUser, handleValidation, register)
authRouter.post('/login', validateLogin, handleValidation, login)
authRouter.post('/refresh', requireRefreshToken, refresh)
authRouter.post('/logout', readRefreshToken, logout)
authRouter.get('/me', requireAuth, getMe)

export default authRouter
