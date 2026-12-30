// npm install mongoose
import mongoose from 'mongoose'

// An object with "$" keys in a filter is compared as a value, not run as an operator. An operator
// that this code means is wrapped in mongoose.trusted().
mongoose.set('sanitizeFilter', true)

mongoose.connection.on('connected', () => {
    console.log('MongoDB server connected!')
})

export const connectDB = async () => {
    // mongoose rejects with a clear message when the variable is not set
    await mongoose.connect(process.env.MONGODB_URI as string)
}
