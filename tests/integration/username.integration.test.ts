import { randomBytes, randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'

import { createNativeGuest } from '@/lib/auth/native/service'
import { prisma } from '@/lib/db/prisma'
import { nativeAuthAction, deleteAccount } from '@/lib/services/mobile-api'
import { GET as checkName, POST as setName } from '@/app/api/v1/account/username/route'
import { nativeSessionResponseSchema } from '@/packages/contracts/src'

describe('usernames (PostgreSQL)', () => {
  const users = new Set<string>()
  const origin = 'https://scorelogic.test'
  const headers = (token?: string, contract = '1.4') => ({ 'content-type': 'application/json', 'x-scorelogic-contract': contract, ...(token ? { authorization: `Bearer ${token}` } : {}) })
  const call = async (response: Promise<Response> | Response) => { const r = await response; return { status: r.status, body: await r.json() } }
  async function guest() {
    const result = await createNativeGuest({ commandId: randomUUID(), installationSecret: randomBytes(32).toString('base64url') })
    users.add(result.user.id)
    return result
  }
  async function register(body: Record<string, unknown>, contract = '1.4') {
    const result = await call(nativeAuthAction(new NextRequest(`${origin}/api/v1/auth/register`, { method: 'POST', headers: headers(undefined, contract), body: JSON.stringify({ commandId: randomUUID(), email: `${randomUUID()}@username.test`, password: 'integration-password', ...body }) }), 'register'))
    if (result.status === 200) users.add(result.body.data.user.id)
    return result
  }
  const check = (token: string, name: string) => call(checkName(new NextRequest(`${origin}/api/v1/account/username?name=${encodeURIComponent(name)}`, { headers: headers(token) })))
  const change = (token: string, username: string) => call(setName(new NextRequest(`${origin}/api/v1/account/username`, { method: 'POST', headers: headers(token), body: JSON.stringify({ username }) })))
  const suffix = () => randomBytes(4).toString('hex')

  beforeAll(() => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.endsWith('_test')) throw new Error('Username integration requires an isolated local *_test database.')
  })
  afterEach(async () => {
    const sessionIds = (await prisma.nativeSession.findMany({ where: { subjectUserId: { in: [...users] } }, select: { id: true } })).map(s => s.id)
    await prisma.nativeAuthReceipt.deleteMany({ where: { sessionId: { in: sessionIds } } })
    await prisma.nativeSession.deleteMany({ where: { id: { in: sessionIds } } })
    await prisma.user.deleteMany({ where: { id: { in: [...users] } } })
    users.clear()
  })
  afterAll(async () => { await prisma.$disconnect() })

  it('claims a username at sign-up, case-insensitively unique, and rejects reusing a command with another name', async () => {
    const name = `Star_${suffix()}`
    const first = await register({ username: name })
    expect(first.status).toBe(200)
    nativeSessionResponseSchema.parse(first.body)
    expect(first.body.data.user.username).toBe(name)
    const clash = await register({ username: name.toLowerCase() })
    expect(clash.status).toBe(409)
    expect(clash.body.error.code).toBe('USERNAME_TAKEN')
    const commandId = randomUUID(), email = `${randomUUID()}@username.test`
    expect((await register({ commandId, email, username: `A_${suffix()}` })).status).toBe(200)
    expect((await register({ commandId, email, username: `B_${suffix()}` })).status).toBe(409)
    const invalid = await register({ username: 'x' })
    expect(invalid.status).toBe(400)
    // An installed 1.3 app parses the user strictly: it must never see the username.
    const old = await register({}, '1.3')
    expect(old.status).toBe(200)
    expect(old.body.data.user).not.toHaveProperty('username')
  })

  it('checks availability for guests and accounts, and changes names freeing the old one', async () => {
    const taken = `Taken_${suffix()}`
    const owner = await register({ username: taken })
    const visitor = await guest()
    expect((await check(visitor.session.accessToken, taken.toUpperCase())).body.data).toEqual({ available: false, reason: 'TAKEN' })
    expect((await check(visitor.session.accessToken, 'admin')).body.data).toEqual({ available: false, reason: 'RESERVED' })
    expect((await check(visitor.session.accessToken, 'x')).body.data).toEqual({ available: false, reason: 'INVALID' })
    const token = owner.body.data.session.accessToken
    expect((await check(token, taken)).body.data).toEqual({ available: true })

    const fresh = `New_${suffix()}`
    const changed = await change(token, fresh)
    expect(changed.status).toBe(200)
    expect(changed.body.data.user.username).toBe(fresh)
    expect((await check(visitor.session.accessToken, taken)).body.data).toEqual({ available: true })
    const recased = await change(token, fresh.toUpperCase())
    expect(recased.status).toBe(200)
    expect(recased.body.data.user.username).toBe(fresh.toUpperCase())
    expect((await change(visitor.session.accessToken, `G_${suffix()}`)).status).toBe(403)

    const other = await register({ username: `Other_${suffix()}` })
    const conflict = await change(other.body.data.session.accessToken, fresh.toLowerCase())
    expect(conflict.status).toBe(409)
    expect(conflict.body.error.code).toBe('USERNAME_TAKEN')

    const refreshed = await call(nativeAuthAction(new NextRequest(`${origin}/api/v1/auth/refresh`, { method: 'POST', headers: headers(), body: JSON.stringify({ commandId: randomUUID(), refreshToken: owner.body.data.session.refreshToken }) }), 'refresh'))
    expect(refreshed.body.data.user.username).toBe(fresh.toUpperCase())
  })

  it('never shows the username to a 1.3 client on guest, login, refresh or a replayed sign-up', async () => {
    const auth = (action: string, body: unknown, contract: string) => call(nativeAuthAction(new NextRequest(`${origin}/api/v1/auth/${action}`, { method: 'POST', headers: headers(undefined, contract), body: JSON.stringify(body) }), action))
    const visitor = await auth('guest', { commandId: randomUUID(), installationSecret: randomBytes(32).toString('base64url') }, '1.3')
    users.add(visitor.body.data.user.id)
    expect(visitor.body.data.user).not.toHaveProperty('username')
    const email = `${randomUUID()}@username.test`, commandId = randomUUID(), name = `Hidden_${suffix()}`
    const created = await register({ commandId, email, username: name })
    expect(created.body.data.user.username).toBe(name)
    const replayed = await auth('register', { commandId, email, password: 'integration-password', username: name }, '1.3')
    expect(replayed.status).toBe(200)
    expect(replayed.body.data.user).not.toHaveProperty('username')
    const login = await auth('login', { commandId: randomUUID(), email, password: 'integration-password' }, '1.3')
    expect(login.body.data.user).not.toHaveProperty('username')
    const refreshed = await auth('refresh', { commandId: randomUUID(), refreshToken: login.body.data.session.refreshToken }, '')
    expect(refreshed.body.data.user).not.toHaveProperty('username')
    const current = await auth('login', { commandId: randomUUID(), email, password: 'integration-password' }, '1.4')
    expect(current.body.data.user.username).toBe(name)
  })

  it('lets an account fix its name once, then waits 7 days between changes; a case-only change is always allowed', async () => {
    const owner = await register({ username: `First_${suffix()}` })
    const token = owner.body.data.session.accessToken, id = owner.body.data.user.id
    const second = `Second_${suffix()}`
    expect((await change(token, second)).status).toBe(200)
    const tooSoon = await change(token, `Third_${suffix()}`)
    expect(tooSoon.status).toBe(409)
    expect(tooSoon.body.error.code).toBe('USERNAME_CHANGE_TOO_SOON')
    expect(tooSoon.body.error.details.reason).toBe('COOLDOWN')
    const retryAt = Date.parse(tooSoon.body.error.details.retryAt)
    expect(retryAt - Date.now()).toBeGreaterThan(6.9 * 86_400_000)
    expect(retryAt - Date.now()).toBeLessThanOrEqual(7 * 86_400_000)
    expect((await change(token, second.toUpperCase())).status).toBe(200)
    await prisma.user.update({ where: { id }, data: { usernameChangedAt: new Date(Date.now() - 7 * 86_400_000 - 1_000) } })
    const later = await change(token, `Later_${suffix()}`)
    expect(later.status).toBe(200)
  })

  it('lets an account without a name choose one at any time, and that first choice starts no wait', async () => {
    const owner = await register({})
    const token = owner.body.data.session.accessToken
    expect((await change(token, `Chosen_${suffix()}`)).status).toBe(200)
    expect((await change(token, `Fixed_${suffix()}`)).status).toBe(200)
    expect((await change(token, `Again_${suffix()}`)).status).toBe(409)
  })

  it('frees the username when the account is deleted', async () => {
    const name = `Gone_${suffix()}`
    const owner = await register({ username: name })
    const deleted = await call(deleteAccount(new NextRequest(`${origin}/api/v1/account/delete`, { method: 'POST', headers: headers(owner.body.data.session.accessToken), body: JSON.stringify({ confirmation: 'DELETE', password: 'integration-password' }) })))
    expect(deleted.status).toBe(200)
    const visitor = await guest()
    expect((await check(visitor.session.accessToken, name)).body.data).toEqual({ available: true })
  })
})
