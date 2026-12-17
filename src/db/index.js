// npm install mongoose
import mongoose from "mongoose";

mongoose.connection.on('connected', () => {
    console.log("MongoDB server connected!")
})

export const connectDB = async () => {
    await mongoose.connect(process.env.MONGODB_URI);
}


