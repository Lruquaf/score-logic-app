import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'

import { usernameLimitKey } from '@/lib/services/mobile-api'

const request = (ip: string) => new NextRequest('https://scorelogic.test/api/v1/account/username', { headers: { 'x-forwarded-for': ip } })

describe('username rate-limit keys', () => {
  it('counts availability checks per client, so fresh guest sessions share one bucket', () => {
    const first = usernameLimitKey('check', request('203.0.113.7'), 'guest-one')
    expect(usernameLimitKey('check', request('203.0.113.7'), 'guest-two')).toBe(first)
    expect(first).toMatch(/^username-check:/)
  })

  it('counts changes per account in a separate bucket, and never puts a raw user id in a key', () => {
    const change = usernameLimitKey('change', request('203.0.113.7'), 'account-secret-id')
    expect(change).toMatch(/^username-change:/)
    expect(change).not.toContain('account-secret-id')
    expect(usernameLimitKey('check', request('203.0.113.7'), 'account-secret-id')).not.toContain('account-secret-id')
    expect(change).not.toBe(usernameLimitKey('change', request('203.0.113.7'), 'other-account'))
  })
})
