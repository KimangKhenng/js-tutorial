import express from 'express'
import {
    createCategory,
    deleteCategory,
    getAllCategories,
    getCategoryById,
    updateCategory,
} from '../controllers/categories.controller.ts'
import {
    validateCreateCategory,
    validateListCategories,
    validateUpdateCategory,
} from '../validations/category.validation.ts'
import { handleValidation, validateId } from '../../../shared/middlewares/validate.ts'

const categoryRouter = express.Router()

categoryRouter.get('/', validateListCategories, handleValidation, getAllCategories)
categoryRouter.get('/:id', validateId, handleValidation, getCategoryById)
categoryRouter.post('/', validateCreateCategory, handleValidation, createCategory)
categoryRouter.patch('/:id', validateId, validateUpdateCategory, handleValidation, updateCategory)
categoryRouter.delete('/:id', validateId, handleValidation, deleteCategory)

export default categoryRouter
