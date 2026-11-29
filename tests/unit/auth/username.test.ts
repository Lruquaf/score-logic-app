import { describe, expect, it } from 'vitest'

import { BLOCKED_FRAGMENTS, checkUsernameFormat } from '@/lib/auth/username'
import { usernameSchema } from '@/packages/contracts/src'

describe('username rules', () => {
  it('accepts 3-20 letters, digits or underscore and trims surrounding space', () => {
    expect(checkUsernameFormat('abc')).toEqual({ ok: true, username: 'abc', key: 'abc' })
    expect(checkUsernameFormat('a'.repeat(20)).ok).toBe(true)
    expect(checkUsernameFormat('  Yavuz_1 ')).toEqual({ ok: true, username: 'Yavuz_1', key: 'yavuz_1' })
  })

  it('rejects other lengths and characters as INVALID', () => {
    for (const raw of ['ab', 'a'.repeat(21), 'a b', 'ä_x1', 'name!', '']) expect(checkUsernameFormat(raw)).toEqual({ ok: false, reason: 'INVALID' })
  })

  it('rejects reserved names in any case and names containing a blocked fragment', () => {
    expect(checkUsernameFormat('Admin')).toEqual({ ok: false, reason: 'RESERVED' })
    expect(checkUsernameFormat('ScoreLogic')).toEqual({ ok: false, reason: 'RESERVED' })
    expect(checkUsernameFormat(`x_${BLOCKED_FRAGMENTS[0].toUpperCase()}_9`)).toEqual({ ok: false, reason: 'RESERVED' })
  })

  it('shares the format with the public contract', () => {
    expect(usernameSchema.safeParse(' Star_Player ').data).toBe('Star_Player')
    expect(usernameSchema.safeParse('ab').success).toBe(false)
  })

  it('does not block innocent names that happen to contain a blocked fragment', () => {
    expect(checkUsernameFormat('Scunthorpe_Fan')).toEqual({ ok: true, username: 'Scunthorpe_Fan', key: 'scunthorpe_fan' })
    expect(checkUsernameFormat('SCUNTHORPE')).toMatchObject({ ok: true })
    expect(checkUsernameFormat('cunt_99')).toEqual({ ok: false, reason: 'RESERVED' })
    expect(checkUsernameFormat('scunthorpe_cunt')).toEqual({ ok: false, reason: 'RESERVED' })
  })
})
