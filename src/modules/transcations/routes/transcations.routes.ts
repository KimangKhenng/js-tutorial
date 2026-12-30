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
import { rateLimits } from '../../../shared/middlewares/limits.ts'
import { handleValidation, validateId } from '../../../shared/middlewares/validate.ts'

const transcationRouter = express.Router()

transcationRouter.use(rateLimits.transcations, requireAuth)

const owned = requireOwnership('Transaction', (id) => transcationModel.findById(id))

transcationRouter.get(
    '/',
    rateLimits['transcations.list'],
    requirePermission('transaction:read'),
    validateListTranscations,
    handleValidation,
    getAllTransactions,
)
transcationRouter.get(
    '/:id',
    rateLimits['transcations.read'],
    requirePermission('transaction:read'),
    validateId,
    handleValidation,
    owned,
    getTransactionById,
)
transcationRouter.post(
    '/',
    rateLimits['transcations.create'],
    requirePermission('transaction:create'),
    validateCreateTranscation,
    handleValidation,
    createTransaction,
)
transcationRouter.patch(
    '/:id',
    rateLimits['transcations.update'],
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
    rateLimits['transcations.delete'],
    requirePermission('transaction:delete'),
    validateId,
    handleValidation,
    owned,
    deleteTransaction,
)

export default transcationRouter
