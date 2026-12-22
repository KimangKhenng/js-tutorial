// npm install mongoose
import mongoose from 'mongoose'

mongoose.connection.on('connected', () => {
    console.log('MongoDB server connected!')
})

export const connectDB = async () => {
    // mongoose rejects with a clear message when the variable is not set
    await mongoose.connect(process.env.MONGODB_URI as string)
}
