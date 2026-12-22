import asyncHandler from 'express-async-handler'
import { categoryModel, type Category } from '../../categories/models/category.model.ts'
import { transcationModel } from '../../transcations/models/transcation.model.ts'
import { HttpError, paginateOptions, pick, sendData, sendPage } from '../../../shared/utils/http.ts'

type IdParams = { id: string }

const FIELDS = ['name'] as const

async function findCategory(id: string) {
    const category = await categoryModel.findById(id)
    if (!category) throw new HttpError(404, 'Category not found')
    return category
}

export const getAllCategories = asyncHandler(async (req, res) => {
    sendPage(res, await categoryModel.paginate({}, paginateOptions(req.query)))
})

export const getCategoryById = asyncHandler<IdParams>(async (req, res) => {
    sendData(res, await findCategory(req.params.id))
})

export const createCategory = asyncHandler(async (req, res) => {
    const newCategory = await categoryModel.create(pick<Category>(req.body, FIELDS))
    sendData(res, newCategory, 201)
})

export const updateCategory = asyncHandler<IdParams>(async (req, res) => {
    const category = await findCategory(req.params.id)
    category.set(pick<Category>(req.body, FIELDS))
    await category.save()
    sendData(res, category)
})

export const deleteCategory = asyncHandler<IdParams>(async (req, res) => {
    const category = await findCategory(req.params.id)
    // Deleting a used category would leave transactions pointing at nothing
    if (await transcationModel.exists({ categoryId: category._id })) {
        throw new HttpError(400, 'Category is used by transactions')
    }
    await category.deleteOne()
    res.json({ success: true, message: 'Category deleted' })
})
