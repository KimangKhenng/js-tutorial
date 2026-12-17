import { transcationModel } from "../models/transcation.model.js"


export const getAllTransactions = async (req, res) => {
    const allTxs = await transcationModel.find({})
    res.json(allTxs)
}

export const getTransactionById = async (req, res) => {
    const Id = req.params.id
    const tx = await transcationModel.findById(Id)
    res.json(tx)
}

export const createTransaction = async (req, res) => {
    const { description, amount, type, categoryId } = req.body
    const newTx = new transcationModel({
        description,
        amount,
        type,
        categoryId
    })
    await newTx.save()
    res.status(201).json(newTx)
}