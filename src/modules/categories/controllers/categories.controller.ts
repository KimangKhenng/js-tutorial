import mongoose, { type HydratedDocument } from 'mongoose'
import asyncHandler from 'express-async-handler'
import { categoryModel, type Category } from '../../categories/models/category.model.ts'
import { transcationModel } from '../../transcations/models/transcation.model.ts'
import { currentUser } from '../../../shared/middlewares/auth.ts'
import { accessScope, ownedObject } from '../../../shared/middlewares/authorize.ts'
import { HttpError, paginateOptions, pick, sendData, sendPage } from '../../../shared/utils/http.ts'

const FIELDS = ['name'] as const

export const getAllCategories = asyncHandler(async (req, res) => {
    // The shared ones (no owner) and the caller's own
    const filter =
        accessScope(res) === 'any' ? {} : { userId: mongoose.trusted({ $in: [null, currentUser(req)._id] }) }
    sendPage(res, await categoryModel.paginate(filter, paginateOptions(req.query)))
})

export const getCategoryById = asyncHandler((req, res) => {
    sendData(res, ownedObject(res))
})

export const createCategory = asyncHandler(async (req, res) => {
    const newCategory = await categoryModel.create({
        ...pick<Category>(req.body, FIELDS),
        userId: accessScope(res) === 'any' ? undefined : currentUser(req)._id,
    })
    sendData(res, newCategory, 201)
})

export const updateCategory = asyncHandler(async (req, res) => {
    const category = ownedObject<HydratedDocument<Category>>(res)
    category.set(pick<Category>(req.body, FIELDS))
    await category.save()
    sendData(res, category)
})

export const deleteCategory = asyncHandler(async (req, res) => {
    const category = ownedObject<HydratedDocument<Category>>(res)
    // Deleting a used category would leave transactions pointing at nothing
    if (await transcationModel.exists({ categoryId: category._id })) {
        throw new HttpError(400, 'Category is used by transactions')
    }
    await category.deleteOne()
    res.json({ success: true, message: 'Category deleted' })
})
