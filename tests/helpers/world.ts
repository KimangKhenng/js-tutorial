// A small world for the permission tests: two users with their own data, an admin and shared data
import mongoose from 'mongoose'
import request from 'supertest'

import app from '../../src/app.ts'
import { categoryModel } from '../../src/modules/categories/models/category.model.ts'
import { transcationModel } from '../../src/modules/transcations/models/transcation.model.ts'
import { permissionModel } from '../../src/shared/authorization/permission.model.ts'
import type { Action, Scope } from '../../src/shared/authorization/permissions.ts'
import { roleModel } from '../../src/shared/authorization/role.model.ts'
import { createAccount } from './auth.ts'

export type Method = 'get' | 'post' | 'patch' | 'delete' | 'head'
export type Account = Awaited<ReturnType<typeof createAccount>>

// as = undefined: a visitor without a token
export function call(as: Pick<Account, 'auth'> | undefined, method: Method, url: string, body?: object) {
    const test = request(app)[method](url)
    if (as) test.set('Authorization', as.auth)
    return body ? test.send(body) : test
}

export async function grant(action: Action, scope: Scope) {
    const permission = await permissionModel.findOne({ name: action }).orFail()
    return { permission: permission._id, scope }
}

// An account with a new role that has exactly these actions
export async function accountWith(name: string, actions: Action[] = [], scope: Scope = 'own') {
    const permissions = await Promise.all(actions.map((action) => grant(action, scope)))
    await roleModel.create({ name, permissions })
    return createAccount(name, name)
}

async function dataOf(userId: mongoose.Types.ObjectId | undefined, name: string) {
    const category = await categoryModel.create({ name, userId })
    // Not used by a transaction, so it can be deleted
    const spare = await categoryModel.create({ name: `${name} spare`, userId })
    return { category: category.id as string, spare: spare.id as string }
}

async function transactionOf(userId: mongoose.Types.ObjectId, categoryId: string) {
    const tx = await transcationModel.create({
        description: 'Lunch',
        amount: 12,
        type: 'expense',
        categoryId,
        userId,
    })
    return tx.id as string
}

export async function buildWorld() {
    const alice = await createAccount('alice')
    const bob = await createAccount('bob')
    const admin = await createAccount('boss', 'admin')
    const shared = await dataOf(undefined, 'Shared')
    const aliceData = await dataOf(alice.user._id, 'Alice')
    const bobData = await dataOf(bob.user._id, 'Bob')
    return {
        alice: { ...alice, ...aliceData, tx: await transactionOf(alice.user._id, aliceData.category) },
        bob: { ...bob, ...bobData, tx: await transactionOf(bob.user._id, bobData.category) },
        admin,
        shared,
    }
}

// Everything stored, to show that a refused request changed nothing
export async function snapshot() {
    const collections = ['users', 'categories', 'transcations', 'roles', 'permissions']
    const content = await Promise.all(
        collections.map((name) => mongoose.connection.collection(name).find().sort({ _id: 1 }).toArray()),
    )
    return mongoose.mongo.BSON.EJSON.stringify(content)
}
