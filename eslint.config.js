import js from '@eslint/js'
import vitest from '@vitest/eslint-plugin'
import prettier from 'eslint-config-prettier'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Guardrail: a client must never choose which database fields get written.
const rawBodyMessage = 'Do not write req.body to the database. Use pick(req.body, FIELDS).'
const writeMethods =
    '/^(create|insertMany|insertOne|set|updateOne|updateMany|replaceOne|findByIdAndUpdate|findOneAndUpdate)$/'
const rawBody = "MemberExpression[object.name='req'][property.name='body']"
// "req.body as Input" or "req.body!" must not hide it from the rules
const wrapper = ':matches(TSAsExpression, TSSatisfiesExpression, TSNonNullExpression, TSTypeAssertion)'
const rawBodyIn = (parent) =>
    [rawBody, `${wrapper} > ${rawBody}`, `${wrapper} > ${wrapper} > ${rawBody}`]
        .map((child) => `${parent} > ${child}`)
        .join(', ')

export default [
    { ignores: ['node_modules/', 'coverage/'] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node },
        rules: {
            eqeqeq: ['error', 'always'],
            'no-var': 'error',
            'prefer-const': 'error',
            // Express finds an error handler by its four arguments, so "next" must stay
            '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^(_|next$)' }],
            'no-console': 'error',
            'no-eval': 'error',
        },
    },
    {
        files: ['src/**/*.ts'],
        rules: {
            'no-restricted-syntax': [
                'error',
                {
                    selector: rawBodyIn(`CallExpression[callee.property.name=${writeMethods}]`),
                    message: rawBodyMessage,
                },
                { selector: rawBodyIn('SpreadElement'), message: rawBodyMessage },
                { selector: rawBodyIn('NewExpression[callee.name=/Model$/]'), message: rawBodyMessage },
            ],
        },
    },
    {
        // The only places that are allowed to print
        files: [
            'src/server.ts',
            'src/db/**/*.ts',
            'src/fixtures/seed.ts',
            'src/shared/middlewares/errors.ts',
            '.claude/hooks/**/*.mjs',
        ],
        rules: { 'no-console': 'off' },
    },
    {
        files: ['tests/**/*.ts'],
        plugins: { vitest },
        rules: {
            ...vitest.configs.recommended.rules,
            // A focused or skipped test would let the rest of the suite go unnoticed
            'vitest/no-focused-tests': 'error',
            'vitest/no-disabled-tests': 'error',
            // supertest's .expect(200) is an assertion too
            'vitest/expect-expect': ['error', { assertFunctionNames: ['expect', 'request.**.expect'] }],
        },
    },
    prettier,
]
