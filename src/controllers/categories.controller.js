import { categoryModel } from "../models/category.model.js"


export const getAllCategories = async (req, res) => {
    const allCategories = await categoryModel.find({})
    res.json(allCategories)
}

export const getCategoryById = async (req, res) => {
    const Id = req.params.id
    const category = await categoryModel.findById(Id)
    if (!category) {
        return res.status(404).json({ error: "Category not found" })
    }
    res.json(category)
}

export const createCategory = async (req, res) => {
    const { name } = req.body
    const newCategory = new categoryModel({
        name
    })
    await newCategory.save()
    res.status(201).json(newCategory)
}
