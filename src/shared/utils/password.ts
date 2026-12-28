import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify<string, string, number, Buffer>(scrypt)

// Stored as "salt:hash", both in hex
export async function hashPassword(password: string) {
    const salt = randomBytes(16).toString('hex')
    const hash = await scryptAsync(password, salt, 64)
    return `${salt}:${hash.toString('hex')}`
}

export async function verifyPassword(password: string, stored: string) {
    const [salt, hash = ''] = stored.split(':')
    const expected = Buffer.from(hash, 'hex')
    const actual = await scryptAsync(password, salt, 64)
    // timingSafeEqual needs equal lengths, and takes the same time wherever the two differ
    return expected.length === actual.length && timingSafeEqual(actual, expected)
}
