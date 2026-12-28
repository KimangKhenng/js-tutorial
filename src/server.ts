import 'dotenv/config'
import type { AddressInfo } from 'node:net'

import app from './app.ts'
import { connectDB } from './db/index.ts'
import { ensureDefaultAccess } from './shared/authorization/access.ts'
import { jwtSecret } from './shared/utils/token.ts'
// PORT=0 asks for any free port (used by the e2e tests)
const PORT = Number(process.env.PORT || 3000)

// Fails at startup, not on the first login
jwtSecret()
await connectDB()
await ensureDefaultAccess()

// src/server.js, after const port = ...
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET is missing or too short. Check .env')
}

const server = app.listen(PORT, (error) => {
    if (error) throw error
    console.log(`Server is running on port ${(server.address() as AddressInfo).port}`)
})
