import cookieParser from 'cookie-parser'
import express from 'express'
import { getMe, login, logout, refresh, register } from '../controllers/auth.controller.ts'
import { validateLogin } from '../validations/auth.validation.ts'
import { validateCreateUser } from '../../users/validations/user.validation.ts'
import { readRefreshToken, requireAuth, requireRefreshToken } from '../../../shared/middlewares/auth.ts'
import { handleValidation } from '../../../shared/middlewares/validate.ts'
import { loginLimiter, rateLimits } from '../../../shared/middlewares/limits.ts'

const authRouter = express.Router()

// Only the auth routes read cookies
authRouter.use(rateLimits.auth, cookieParser())

authRouter.post('/register', rateLimits['auth.register'], validateCreateUser, handleValidation, register)
authRouter.post('/login', loginLimiter, validateLogin, handleValidation, login)
authRouter.post('/refresh', rateLimits['auth.refresh'], requireRefreshToken, refresh)
authRouter.post('/logout', rateLimits['auth.logout'], readRefreshToken, logout)
authRouter.get('/me', requireAuth, rateLimits['auth.me'], getMe)

export default authRouter
