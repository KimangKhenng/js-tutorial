import { userModel } from '../../src/modules/users/models/user.model.ts'
import { roleModel } from '../../src/shared/authorization/role.model.ts'
import { signAccessToken } from '../../src/shared/utils/token.ts'

// Saves a user and returns the Authorization header that logs them in
export async function createAccount(username: string, role = 'user') {
    const user = await userModel.create({
        username,
        email: `${username}@example.com`,
        // Not a real hash: log in through the token, not the password
        passwordHash: 'salt:hash',
        firstName: 'Test',
        lastName: 'Account',
        role: (await roleModel.findOne({ name: role }).orFail())._id,
    })
    return { user, auth: `Bearer ${signAccessToken(user.id)}` }
}
