import express from 'express'
const PORT = 3000
const app = express()

const transactions = [
    { id: 1, description: "Salary", amount: 2500.0, type: "income", category: "Work", date: "2026-12-01" },
    { id: 2, description: "Rent", amount: 800.0, type: "expense", category: "Housing", date: "2026-12-02" },
    { id: 3, description: "Groceries", amount: 64.35, type: "expense", category: "Food", date: "2026-12-03" },
    { id: 4, description: "Freelance project", amount: 450.0, type: "income", category: "Work", date: "2026-12-05" },
    { id: 5, description: "Electricity bill", amount: 42.8, type: "expense", category: "Utilities", date: "2026-12-06" },
    { id: 6, description: "Coffee", amount: 3.5, type: "expense", category: "Food", date: "2026-12-08" },
    { id: 7, description: "Internet", amount: 25.0, type: "expense", category: "Utilities", date: "2026-12-10" },
    { id: 8, description: "Gift from friend", amount: 100.0, type: "income", category: "Gift", date: "2026-12-12" }
]

app.get('/api/health', (req, res) => {
    res.json({
        message: "Server is healthy!"
    })
})

app.get('/api/transcations/:id', (req, res) => {
    const Id = req.params.id
    console.log(Id)
    res.json(Id)
})



app.get('/api/transcations', (req, res) => {
    let filteredTranscations = [...transactions]
    if (req.query.type) {
        filteredTranscations = filteredTranscations.filter((t) => t.type == req.query.type)
    }
    if (req.query.category) {
        filteredTranscations = filteredTranscations.filter((t) => t.category == req.query.category)
    }
    res.json(filteredTranscations)
})

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`)
})
