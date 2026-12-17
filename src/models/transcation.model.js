import mongoose from "mongoose";

const transactionSchema = new mongoose.Schema(
    {
        description: String,
        amount: Number,
        type: {
            type: String,
            enum: ["income", "expense"],
        },
        categoryId: {
            type: mongoose.Types.ObjectId,
            ref: "Category",
        },
    },
    {
        timestamps: true,
    },
);

export const transcationModel = mongoose.model(
    "Transcation",
    transactionSchema,
);
