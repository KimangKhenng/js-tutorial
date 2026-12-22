import { randomBytes, scrypt } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify<string, string, number, Buffer>(scrypt)

// Stored as "salt:hash", both in hex
export async function hashPassword(password: string) {
    const salt = randomBytes(16).toString('hex')
    const hash = await scryptAsync(password, salt, 64)
    return `${salt}:${hash.toString('hex')}`
}
