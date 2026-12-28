import mongoose, { type InferSchemaType, type PaginateModel } from 'mongoose'
import mongoosePaginate from 'mongoose-paginate-v2'

const transactionSchema = new mongoose.Schema(
    {
        description: {
            type: String,
            required: true,
            trim: true,
        },
        amount: {
            type: Number,
            required: true,
            trim: true,
        },
        type: {
            type: String,
            enum: ['income', 'expense'],
            required: true,
        },
        categoryId: {
            required: true,
            type: mongoose.Types.ObjectId,
            ref: 'Category',
        },
        // The owner
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },
    },
    {
        timestamps: true,
    },
)

transactionSchema.plugin(mongoosePaginate)

export type Transcation = InferSchemaType<typeof transactionSchema>

export const transcationModel = mongoose.model<Transcation, PaginateModel<Transcation>>(
    'Transcation',
    transactionSchema,
)
