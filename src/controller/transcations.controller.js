import { transactions } from "../data/store.js"


export const getAllTransactions = (req, res) => {
    let filteredTranscations = [...transactions]
    if (req.query.type) {
        filteredTranscations = filteredTranscations.filter((t) => t.type == req.query.type)
    }
    if (req.query.category) {
        filteredTranscations = filteredTranscations.filter((t) => t.category == req.query.category)
    }
    res.json(filteredTranscations)
}

export const getTransactionById = (req, res) => {
    const Id = req.params.id
    console.log(Id)
    res.json(Id)
}

export const createTransaction = (req, res) => {
    const { id, description, amount, type, category } = req.body
    transactions.push({ id, description, amount, type, category, date: new Date().toDateString() })
    res.status(201).json({ id, description, amount, type, category })
}