import type { NextRequest } from 'next/server'

vi.mock('@auth/prisma-adapter', () => ({
  PrismaAdapter: vi.fn().mockReturnValue({})
}))

const deleteCookie = vi.fn()
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ delete: deleteCookie }))
}))

vi.mock('@/lib/auth/anonymous', () => ({
  ANON_COOKIE: 'sl-anon-id',
  getAnonymousCookieValue: vi.fn().mockReturnValue('anonymous-1'),
  mergeAnonymousProgress: vi.fn()
}))

vi.mock('@/lib/auth/env', () => ({
  getAuthSecret: vi.fn().mockReturnValue('unit-test-auth-secret')
}))

vi.mock('@/lib/db/prisma', () => ({
  prisma: { user: { findUnique: vi.fn() } }
}))

describe('auth merge callback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('blocks sign-in when anonymous history cannot be merged', async () => {
    const { mergeAnonymousProgress } = await import('@/lib/auth/anonymous')
    const { buildAuthConfig } = await import('@/lib/auth/config')
    vi.mocked(mergeAnonymousProgress).mockRejectedValueOnce(
      new Error('merge failed')
    )
    const callback = buildAuthConfig({} as NextRequest).callbacks?.signIn

    expect(callback).toBeTypeOf('function')
    await expect(
      callback!({
        user: { id: 'real-1' }
      } as never)
    ).rejects.toThrow('merge failed')
  })

  it('signs in without merging when the guest cookie was already merged into another account', async () => {
    const { mergeAnonymousProgress } = await import('@/lib/auth/anonymous')
    const { AnonymousMergeConflictError } = await import('@/lib/auth/anonymousMerge')
    const { buildAuthConfig } = await import('@/lib/auth/config')
    vi.mocked(mergeAnonymousProgress).mockRejectedValueOnce(new AnonymousMergeConflictError())
    const callback = buildAuthConfig({} as NextRequest).callbacks?.signIn

    await expect(callback!({ user: { id: 'real-1' } } as never)).resolves.toBe(true)
    expect(deleteCookie).toHaveBeenCalledWith('sl-anon-id')
  })

  it('allows sign-in only after the merge transaction succeeds', async () => {
    const { mergeAnonymousProgress } = await import('@/lib/auth/anonymous')
    const { buildAuthConfig } = await import('@/lib/auth/config')
    vi.mocked(mergeAnonymousProgress).mockResolvedValueOnce({
      status: 'merged',
      sourceUserId: 'anonymous-1',
      targetUserId: 'real-1',
      affectedPuzzleCount: 1,
      movedAttemptCount: 2,
      movedSubmissionCount: 1
    })
    const callback = buildAuthConfig({} as NextRequest).callbacks?.signIn

    await expect(
      callback!({
        user: { id: 'real-1' }
      } as never)
    ).resolves.toBe(true)
    expect(mergeAnonymousProgress).toHaveBeenCalledWith(
      'anonymous-1',
      'real-1'
    )
  })

  it('invalidates an otherwise valid web JWT when its account has been deleted', async () => {
    const { prisma } = await import('@/lib/db/prisma')
    const { buildAuthConfig } = await import('@/lib/auth/config')
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null)
    const callback = buildAuthConfig().callbacks!.jwt!
    await expect(callback({ token: { userId: 'deleted-account' } } as never)).resolves.toBeNull()
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: 'deleted-account' }, select: { id: true } })
  })
})
