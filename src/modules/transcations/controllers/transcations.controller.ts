import asyncHandler from 'express-async-handler'
import { categoryModel } from '../../categories/models/category.model.ts'
import { transcationModel, type Transcation } from '../../transcations/models/transcation.model.ts'
import { HttpError, paginateOptions, pick, sendData, sendPage } from '../../../shared/utils/http.ts'

type IdParams = { id: string }
// The client sends the category id as a string
type TransactionInput = Pick<Transcation, 'description' | 'amount' | 'type'> & { categoryId: string }

const FIELDS = ['description', 'amount', 'type', 'categoryId'] as const

async function findTransaction(id: string) {
    const tx = await transcationModel.findById(id)
    if (!tx) throw new HttpError(404, 'Transaction not found')
    return tx
}

async function assertCategoryExists(categoryId: string | undefined) {
    if (categoryId !== undefined && !(await categoryModel.exists({ _id: categoryId }))) {
        throw new HttpError(400, 'Category does not exist')
    }
}

// ?type=income&categoryId=...
export const getAllTransactions = asyncHandler(async (req, res) => {
    const filter = pick<Record<'type' | 'categoryId', string>>(req.query, ['type', 'categoryId'])
    sendPage(res, await transcationModel.paginate(filter, paginateOptions(req.query)))
})

export const getTransactionById = asyncHandler<IdParams>(async (req, res) => {
    sendData(res, await findTransaction(req.params.id))
})

export const createTransaction = asyncHandler(async (req, res) => {
    const input = pick<TransactionInput>(req.body, FIELDS)
    await assertCategoryExists(input.categoryId)
    sendData(res, await transcationModel.create(input), 201)
})

export const updateTransaction = asyncHandler<IdParams>(async (req, res) => {
    const tx = await findTransaction(req.params.id)
    const input = pick<TransactionInput>(req.body, FIELDS)
    await assertCategoryExists(input.categoryId)
    tx.set(input)
    await tx.save()
    sendData(res, tx)
})

export const deleteTransaction = asyncHandler<IdParams>(async (req, res) => {
    const tx = await findTransaction(req.params.id)
    await tx.deleteOne()
    res.json({ success: true, message: 'Transaction deleted' })
})
