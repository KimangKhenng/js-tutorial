import { permissionModel } from './permission.model.ts'
import { ACTIONS, DEFAULT_ROLES, type Action, type Scope } from './permissions.ts'
import { roleModel } from './role.model.ts'

// How far a role may go with an action, or undefined when it may not at all.
// Read from the database every time, so a changed role applies at once.
// Another project writes these records, so a bad entry is skipped, not trusted to have a shape.
export async function scopeOf(roleId: unknown, action: Action): Promise<Scope | undefined> {
    const [role, permission] = await Promise.all([
        roleModel.findById(roleId).lean(),
        permissionModel.findOne({ name: action }).lean(),
    ])
    if (!permission || !Array.isArray(role?.permissions)) return undefined
    const scopes = role.permissions
        .filter((grant) => String(grant?.permission) === String(permission._id))
        .map((grant) => grant.scope)
    if (scopes.includes('any')) return 'any'
    return scopes.includes('own') ? 'own' : undefined
}

// Adds what is missing. A permission or role that exists is left as it is, so edits survive a restart.
export async function ensureDefaultAccess() {
    // Without the unique indexes, servers that start together each add their own copy
    await Promise.all([permissionModel.init(), roleModel.init()])
    await Promise.all(
        Object.entries(ACTIONS).map(([name, description]) =>
            permissionModel.updateOne(
                { name },
                { $setOnInsert: { name, description } },
                { upsert: true, timestamps: false },
            ),
        ),
    )
    // Roles refer to permissions by id, so those have to exist first
    const ids = new Map((await permissionModel.find().lean()).map(({ name, _id }) => [name, _id]))
    await Promise.all(
        DEFAULT_ROLES.map((role) => {
            const permissions = role.permissions.map((grant) => ({
                permission: ids.get(grant.permission),
                scope: grant.scope,
            }))
            return roleModel.updateOne(
                { name: role.name },
                { $setOnInsert: { ...role, permissions } },
                { upsert: true, timestamps: false },
            )
        }),
    )
}
