import express from 'express'
import {
    createTransaction,
    deleteTransaction,
    getAllTransactions,
    getTransactionById,
    updateTransaction,
} from '../controllers/transcations.controller.ts'
import { transcationModel } from '../models/transcation.model.ts'
import {
    validateCreateTranscation,
    validateListTranscations,
    validateUpdateTranscation,
} from '../validations/transcation.validation.ts'
import { requireAuth } from '../../../shared/middlewares/auth.ts'
import { requireOwnership, requirePermission } from '../../../shared/middlewares/authorize.ts'
import { handleValidation, validateId } from '../../../shared/middlewares/validate.ts'

const transcationRouter = express.Router()

transcationRouter.use(requireAuth)

const owned = requireOwnership('Transaction', (id) => transcationModel.findById(id))

transcationRouter.get(
    '/',
    requirePermission('transaction:read'),
    validateListTranscations,
    handleValidation,
    getAllTransactions,
)
transcationRouter.get(
    '/:id',
    requirePermission('transaction:read'),
    validateId,
    handleValidation,
    owned,
    getTransactionById,
)
transcationRouter.post(
    '/',
    requirePermission('transaction:create'),
    validateCreateTranscation,
    handleValidation,
    createTransaction,
)
transcationRouter.patch(
    '/:id',
    requirePermission('transaction:update'),
    validateId,
    handleValidation,
    owned,
    validateUpdateTranscation,
    handleValidation,
    updateTransaction,
)
transcationRouter.delete(
    '/:id',
    requirePermission('transaction:delete'),
    validateId,
    handleValidation,
    owned,
    deleteTransaction,
)

export default transcationRouter
