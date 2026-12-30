import mongoose, { type HydratedDocument, type Types } from 'mongoose'
import asyncHandler from 'express-async-handler'
import { categoryModel } from '../../categories/models/category.model.ts'
import { transcationModel, type Transcation } from '../../transcations/models/transcation.model.ts'
import { currentUser } from '../../../shared/middlewares/auth.ts'
import { accessScope, ownedObject } from '../../../shared/middlewares/authorize.ts'
import { HttpError, paginateOptions, pick, sendData, sendPage } from '../../../shared/utils/http.ts'

// The client sends the category id as a string
type TransactionInput = Pick<Transcation, 'description' | 'amount' | 'type'> & { categoryId: string }

const FIELDS = ['description', 'amount', 'type', 'categoryId'] as const

// A transaction may only use a shared category or one of its owner's
async function assertCategoryUsable(categoryId: string | undefined, ownerId: Types.ObjectId) {
    if (categoryId === undefined) return
    if (
        !(await categoryModel.exists({ _id: categoryId, userId: mongoose.trusted({ $in: [null, ownerId] }) }))
    ) {
        throw new HttpError(400, 'Category does not exist')
    }
}

// ?type=income&categoryId=...
export const getAllTransactions = asyncHandler(async (req, res) => {
    const filter = {
        ...pick<Record<'type' | 'categoryId', string>>(req.query, ['type', 'categoryId']),
        ...(accessScope(res) === 'own' && { userId: currentUser(req)._id }),
    }
    sendPage(res, await transcationModel.paginate(filter, paginateOptions(req.query)))
})

export const getTransactionById = asyncHandler((req, res) => {
    sendData(res, ownedObject(res))
})

export const createTransaction = asyncHandler(async (req, res) => {
    const input = pick<TransactionInput>(req.body, FIELDS)
    const userId = currentUser(req)._id
    await assertCategoryUsable(input.categoryId, userId)
    sendData(res, await transcationModel.create({ ...input, userId }), 201)
})

export const updateTransaction = asyncHandler(async (req, res) => {
    const tx = ownedObject<HydratedDocument<Transcation>>(res)
    const input = pick<TransactionInput>(req.body, FIELDS)
    await assertCategoryUsable(input.categoryId, tx.userId)
    tx.set(input)
    await tx.save()
    sendData(res, tx)
})

export const deleteTransaction = asyncHandler(async (req, res) => {
    await ownedObject<HydratedDocument<Transcation>>(res).deleteOne()
    res.json({ success: true, message: 'Transaction deleted' })
})
