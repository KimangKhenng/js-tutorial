import express from 'express'
import asyncHandler from 'express-async-handler'

const healthRouter = express.Router()

healthRouter.get(
    '/',
    asyncHandler((req, res) => {
        res.json({
            success: true,
            data: { message: 'Server is healthy!' },
        })
    }),
)

export default healthRouter
