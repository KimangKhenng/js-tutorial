import express from 'express'
import {
    createCategory,
    deleteCategory,
    getAllCategories,
    getCategoryById,
    updateCategory,
} from '../controllers/categories.controller.ts'
import { categoryModel } from '../models/category.model.ts'
import {
    validateCreateCategory,
    validateListCategories,
    validateUpdateCategory,
} from '../validations/category.validation.ts'
import { requireAuth } from '../../../shared/middlewares/auth.ts'
import { requireOwnership, requirePermission } from '../../../shared/middlewares/authorize.ts'
import { handleValidation, validateId } from '../../../shared/middlewares/validate.ts'

const categoryRouter = express.Router()

categoryRouter.use(requireAuth)

const owned = requireOwnership('Category', (id) => categoryModel.findById(id), { hasShared: true })

categoryRouter.get(
    '/',
    requirePermission('category:read'),
    validateListCategories,
    handleValidation,
    getAllCategories,
)
categoryRouter.get(
    '/:id',
    requirePermission('category:read'),
    validateId,
    handleValidation,
    owned,
    getCategoryById,
)
categoryRouter.post(
    '/',
    requirePermission('category:create'),
    validateCreateCategory,
    handleValidation,
    createCategory,
)
categoryRouter.patch(
    '/:id',
    requirePermission('category:update'),
    validateId,
    handleValidation,
    owned,
    validateUpdateCategory,
    handleValidation,
    updateCategory,
)
categoryRouter.delete(
    '/:id',
    requirePermission('category:delete'),
    validateId,
    handleValidation,
    owned,
    deleteCategory,
)

export default categoryRouter
