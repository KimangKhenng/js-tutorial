import 'dotenv/config'
import type { AddressInfo } from 'node:net'

import app from './app.ts'
import { connectDB } from './db/index.ts'
// PORT=0 asks for any free port (used by the e2e tests)
const PORT = Number(process.env.PORT || 3000)

await connectDB()

const server = app.listen(PORT, (error) => {
    if (error) throw error
    console.log(`Server is running on port ${(server.address() as AddressInfo).port}`)
})
