import express from 'express'
import {
    createTransaction,
    deleteTransaction,
    getAllTransactions,
    getTransactionById,
    updateTransaction,
} from '../controllers/transcations.controller.ts'
import {
    validateCreateTranscation,
    validateListTranscations,
    validateUpdateTranscation,
} from '../validations/transcation.validation.ts'
import { handleValidation, validateId } from '../../../shared/middlewares/validate.ts'

const transcationRouter = express.Router()

transcationRouter.get('/', validateListTranscations, handleValidation, getAllTransactions)
transcationRouter.get('/:id', validateId, handleValidation, getTransactionById)
transcationRouter.post('/', validateCreateTranscation, handleValidation, createTransaction)
transcationRouter.patch('/:id', validateId, validateUpdateTranscation, handleValidation, updateTransaction)
transcationRouter.delete('/:id', validateId, handleValidation, deleteTransaction)

export default transcationRouter
