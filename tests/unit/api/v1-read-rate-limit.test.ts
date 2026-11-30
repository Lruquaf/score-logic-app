import { describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/auth/native/request', () => ({
  requireNativeRequest: vi.fn(async (request: NextRequest) => ({ userId: request.headers.get('x-test-user')!, isAnonymous: true, sessionId: 's' })),
  resolveNativeRequest: vi.fn(async () => null)
}))

import { v1Read } from '@/lib/api/v1'
import { RATE_LIMIT_RULES } from '@/lib/security/rate-limit'

const read = (user: string) => v1Read(
  new NextRequest('https://scorelogic.test/api/v1/user/stats', { headers: { authorization: 'Bearer t', 'x-test-user': user } }),
  async () => Response.json({ ok: true })
)

describe('v1 read rate limit', () => {
  it('limits authenticated reads per user and leaves other users untouched', async () => {
    for (let index = 0; index < RATE_LIMIT_RULES.read.limit; index += 1) expect((await read('reader-a')).status).toBe(200)
    const limited = await read('reader-a')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toMatch(/^\d+$/)
    expect((await limited.json()).error.code).toBe('RATE_LIMITED')
    expect((await read('reader-b')).status).toBe(200)
  })
})
