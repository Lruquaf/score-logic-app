import { describe, expect, it } from 'vitest'

import { clientContractMinor, shapeForClientContract, STARS_CONTRACT, withClientContract } from '@/lib/api/v1'

const request = (contract?: string) => new Request('https://scorelogic.test/api/v1/x', { headers: contract ? { 'x-scorelogic-contract': contract } : {} })
const attempt = { id: 'a1', kind: 'STANDARD', status: 'SOLVED', submissionCount: 1, stars: 3, timingMode: 'ACTIVE', activeSince: null }
const shaped = (contract: string | undefined, value: unknown) => withClientContract(request(contract), () => shapeForClientContract(value))

describe('client contract gating', () => {
  it('parses the declared minor version', () => {
    expect(STARS_CONTRACT).toBe('1.4')
    expect(clientContractMinor(request())).toBe(2)
    expect(clientContractMinor(request('garbage'))).toBe(2)
    expect(clientContractMinor(request('1.3'))).toBe(3)
    expect(clientContractMinor(request('1.4.2'))).toBe(4)
    expect(clientContractMinor(request('2.0'))).toBe(Infinity)
  })

  it('removes 1.4 star fields for a 1.3 client but keeps its 1.3 timing fields', () => {
    const out = shaped('1.3', { progress: { puzzleId: 'p', status: 'COMPLETED', bestStars: 2, currentAttempt: attempt } }) as any
    expect(out.progress).not.toHaveProperty('bestStars')
    expect(out.progress.currentAttempt).not.toHaveProperty('stars')
    expect(out.progress.currentAttempt.timingMode).toBe('ACTIVE')
  })

  it('keeps every field for a 1.4 client', () => {
    const out = shaped('1.4', { progress: { puzzleId: 'p', status: 'COMPLETED', bestStars: 2, currentAttempt: attempt } }) as any
    expect(out.progress.bestStars).toBe(2)
    expect(out.progress.currentAttempt.stars).toBe(3)
  })

  it('removes star and timing fields when no contract is declared', () => {
    const out = shaped(undefined, { progress: { puzzleId: 'p', status: 'COMPLETED', bestStars: 2, currentAttempt: attempt } }) as any
    expect(out.progress).not.toHaveProperty('bestStars')
    expect(out.progress.currentAttempt).not.toHaveProperty('stars')
    expect(out.progress.currentAttempt).not.toHaveProperty('timingMode')
  })

  it('removes bestStars from campaign catalog progress items for a 1.3 client', () => {
    const out = shaped('1.3', { puzzles: [], progress: [{ puzzleId: 'p', status: 'COMPLETED', bestStars: 1 }] }) as any
    expect(out.progress[0]).not.toHaveProperty('bestStars')
    expect(out.progress[0].puzzleId).toBe('p')
  })

  it('removes the 1.4 username from user objects for older clients only', () => {
    const user = { id: 'u1', email: 'a@b.test', isAnonymous: false, username: 'Star_Player' }
    expect((shaped('1.3', { user }) as any).user).not.toHaveProperty('username')
    expect((shaped(undefined, { user }) as any).user).not.toHaveProperty('username')
    expect((shaped('1.4', { user }) as any).user.username).toBe('Star_Player')
  })
})
