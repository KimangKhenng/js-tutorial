import express from 'express'
import { createTransaction, getAllTransactions, getTransactionById } from '../controllers/transcations.controller.js'
import { validateCreateTranscation } from '../middlewares/schema.validate.js'
import { handleValidation } from '../middlewares/index.js'

const transcationRouter = express.Router()

transcationRouter.get('/:id', getTransactionById)
transcationRouter.get('/', getAllTransactions)
transcationRouter.post('/', validateCreateTranscation, handleValidation, createTransaction)

export default transcationRouter