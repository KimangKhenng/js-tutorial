import express from 'express'
import docsRouter from './docs/docs.routes.ts'
import authRouter from './modules/auth/routes/auth.routes.ts'
import healthRouter from './modules/health/routes/health.routes.ts'
import transcationRouter from './modules/transcations/routes/transcations.routes.ts'
import categoryRouter from './modules/categories/routes/categories.routes.ts'
import userRouter from './modules/users/routes/users.routes.ts'
import { errorHandler, notFound } from './shared/middlewares/errors.ts'
import { rateLimits } from './shared/middlewares/limits.ts'
import { sanitize } from './shared/middlewares/sanitize.ts'
import morgan from 'morgan'
import helmet from 'helmet'
const app = express()
// Number of proxies in front (1 behind nginx), so req.ip is the client and not the proxy
app.set('trust proxy', Number(process.env.TRUST_PROXY || 0))
// No request log while testing
app.use(morgan('common', { skip: () => process.env.NODE_ENV === 'test' }))
app.use(helmet())
// Before the body is read, so bad JSON and unknown routes are counted too
app.use(rateLimits.api)
app.use(express.json({ limit: '10kb' }))
app.use(sanitize)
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
