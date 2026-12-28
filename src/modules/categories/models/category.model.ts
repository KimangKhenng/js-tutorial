import mongoose, { type InferSchemaType, type PaginateModel } from 'mongoose'
import mongoosePaginate from 'mongoose-paginate-v2'

const categorySchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },
        // The owner. A shared category has none.
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            index: true,
        },
    },
    {
        timestamps: true,
    },
)

categorySchema.plugin(mongoosePaginate)

export type Category = InferSchemaType<typeof categorySchema>

export const categoryModel = mongoose.model<Category, PaginateModel<Category>>('Category', categorySchema)
