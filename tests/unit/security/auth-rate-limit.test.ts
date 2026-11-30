import { NextRequest } from 'next/server'

vi.mock('@/auth', () => ({
  GET: vi.fn(),
  POST: vi.fn(async () => new Response(null, { status: 200 }))
}))
vi.mock('@auth/prisma-adapter', () => ({ PrismaAdapter: vi.fn().mockReturnValue({}) }))
vi.mock('@/lib/auth/env', () => ({ getAuthSecret: vi.fn().mockReturnValue('unit-test-auth-secret') }))
vi.mock('@/lib/db/prisma', () => ({
  prisma: { user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1', email: 'player@example.test', name: null, image: null, passwordHash: 'hash' }) } }
}))
vi.mock('@/lib/auth/password', async (original) => ({
  ...(await original<typeof import('@/lib/auth/password')>()),
  verifyPassword: vi.fn(async (password: string) => password === 'correct-password')
}))

describe('web authentication rate limits', () => {
  it('ignores unverified cookies, so fresh cookies from one IP share the auth bucket', async () => {
    const { POST } = await import('@/app/api/auth/[...nextauth]/route')
    const statuses: number[] = []
    for (let index = 0; index < 21; index++) {
      const response = await POST(new NextRequest('http://localhost/api/auth/callback/credentials', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.21', cookie: `authjs.session-token=random-${index}; sl-anon-id=anon-${index}` }
      }))
      statuses.push(response.status)
    }
    expect(statuses.slice(0, 20).every((status) => status === 200)).toBe(true)
    expect(statuses[20]).toBe(429)
  })

  it('blocks an account after ten failed logins, even with the right password', async () => {
    const { buildAuthConfig } = await import('@/lib/auth/config')
    const provider = buildAuthConfig().providers[0] as unknown as { options: { authorize: (credentials: Record<string, string>) => Promise<unknown> } }
    const authorize = (password: string) => provider.options.authorize({ email: 'Player@Example.test', password })

    for (let index = 0; index < 10; index++) expect(await authorize('wrong-password')).toBeNull()
    expect(await authorize('correct-password')).toBeNull()

    const { isLoginLocked } = await import('@/lib/security/rate-limit')
    expect(await isLoginLocked('other@example.test')).toBe(false)
    expect(await isLoginLocked('player@example.test')).toBe(true)
  })

  it('verifies a password even when the email has no account', async () => {
    const { buildAuthConfig } = await import('@/lib/auth/config')
    const { prisma } = await import('@/lib/db/prisma')
    const { verifyPassword } = await import('@/lib/auth/password')
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null)
    vi.mocked(verifyPassword).mockClear()
    const provider = buildAuthConfig().providers[0] as unknown as { options: { authorize: (credentials: Record<string, string>) => Promise<unknown> } }
    expect(await provider.options.authorize({ email: 'missing@example.test', password: 'any-password' })).toBeNull()
    expect(verifyPassword).toHaveBeenCalledWith('any-password', undefined)
  })
})
