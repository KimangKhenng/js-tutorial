import express from 'express'
import asyncHandler from 'express-async-handler'

import { rateLimits } from '../../../shared/middlewares/limits.ts'

const healthRouter = express.Router()

healthRouter.get(
    '/',
    rateLimits.health,
    asyncHandler((req, res) => {
        res.json({
            success: true,
            data: { message: 'Server is healthy!' },
        })
    }),
)

export default healthRouter
