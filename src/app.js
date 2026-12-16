import express from 'express'
import transcationRouter from './routes/transcations.routes.js'
import { errorHandler, notFound } from './middleware/errors.js'
import morgan from 'morgan'
import helmet from 'helmet'
const app = express()
app.use(express.json())
app.use(morgan('common'))
app.use(helmet())
// req.body

app.get('/api/health', (req, res) => {
    res.json({
        message: "Server is healthy!"
    })
})

app.use('/api/transcations', transcationRouter)
app.use(notFound)
app.use(errorHandler)

export default app