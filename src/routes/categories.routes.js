import express from 'express'
import { createCategory, getAllCategories, getCategoryById } from '../controllers/categories.controller.js'
import { validateCreateCategory } from '../middlewares/schema.validate.js'
import { handleValidation } from '../middlewares/index.js'

const categoryRouter = express.Router()

categoryRouter.get('/:id', getCategoryById)
categoryRouter.get('/', getAllCategories)
categoryRouter.post('/', validateCreateCategory, handleValidation, createCategory)

export default categoryRouter
