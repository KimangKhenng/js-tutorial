import express from 'express'
import docsRouter from './docs/docs.routes.ts'
import authRouter from './modules/auth/routes/auth.routes.ts'
import healthRouter from './modules/health/routes/health.routes.ts'
import transcationRouter from './modules/transcations/routes/transcations.routes.ts'
import categoryRouter from './modules/categories/routes/categories.routes.ts'
import userRouter from './modules/users/routes/users.routes.ts'
import { errorHandler, notFound } from './shared/middlewares/errors.ts'
import morgan from 'morgan'
import helmet from 'helmet'
const app = express()
app.use(express.json())
// No request log while testing
app.use(morgan('common', { skip: () => process.env.NODE_ENV === 'test' }))
app.use(helmet())
// req.body

app.use('/docs', docsRouter)
app.use('/api/health', healthRouter)
app.use('/api/auth', authRouter)
app.use('/api/transcations', transcationRouter)
app.use('/api/categories', categoryRouter)
app.use('/api/users', userRouter)
app.use(notFound)
app.use(errorHandler)

export default app
