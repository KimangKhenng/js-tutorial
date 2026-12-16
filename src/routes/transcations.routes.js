import express from 'express'
import { createTransaction, getAllTransactions, getTransactionById } from '../controller/transcations.controller.js'
import { validateCreateTranscation } from '../middleware/schema.validate.js'
import { handleValidation } from '../middleware/index.js'

const transcationRouter = express.Router()

transcationRouter.get('/:id', getTransactionById)
transcationRouter.get('/', getAllTransactions)
transcationRouter.post('/', validateCreateTranscation, handleValidation, createTransaction)

export default transcationRouter