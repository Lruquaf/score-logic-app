import { describe, expect, it, vi } from 'vitest'

const scrypt = vi.hoisted(() => ({ calls: 0 }))
vi.mock('node:crypto', async (original) => {
  const actual = await original<typeof import('node:crypto')>()
  const counted = (...args: Parameters<typeof actual.scrypt>) => { scrypt.calls += 1; return actual.scrypt(...args) }
  return { ...actual, default: { ...actual, scrypt: counted }, scrypt: counted }
})

import { hashPassword, verifyPassword } from '@/lib/auth/password'

describe('password verification timing', () => {
  it('runs scrypt even when there is no usable stored hash', async () => {
    for (const stored of [null, undefined, '', 'not-a-hash']) {
      scrypt.calls = 0
      expect(await verifyPassword('some-password', stored)).toBe(false)
      expect(scrypt.calls).toBe(1)
    }
  })

  it('still verifies real hashes', async () => {
    const stored = await hashPassword('correct-password')
    expect(await verifyPassword('correct-password', stored)).toBe(true)
    expect(await verifyPassword('wrong-password', stored)).toBe(false)
  })
})
