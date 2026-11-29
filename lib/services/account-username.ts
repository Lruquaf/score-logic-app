import { Prisma, type PrismaClient } from '@prisma/client'

import { NativeAuthError, usernameTaken, type NativeAuthResult, type NativePrincipal } from '@/lib/auth/native/service'
import { checkUsernameFormat, type UsernameRejection } from '@/lib/auth/username'
import { prisma } from '@/lib/db/prisma'

type Database = Pick<PrismaClient, 'user'>

/** Wait between replacing one username with another. Choosing a first name, or changing only its case, is always allowed. */
export const USERNAME_CHANGE_COOLDOWN_MS = 7 * 86_400_000

/** Availability for the sign-up and change forms. The caller's own current name counts as available. */
export async function usernameAvailability(principal: NativePrincipal, raw: string, db: Database = prisma): Promise<{ available: boolean; reason?: UsernameRejection }> {
  const check = checkUsernameFormat(raw)
  if (!check.ok) return { available: false, reason: check.reason }
  const holder = await db.user.findUnique({ where: { usernameKey: check.key }, select: { id: true } })
  return holder && holder.id !== principal.userId ? { available: false, reason: 'TAKEN' } : { available: true }
}

const tooSoon = (retryAt: Date) => new NativeAuthError(409, 'USERNAME_CHANGE_TOO_SOON', 'You can change your username once every 7 days.', { reason: 'COOLDOWN', retryAt: retryAt.toISOString() })

/**
 * Sets or changes an account's username. The old name is free at once.
 * - No name yet: always allowed and starts no wait (so a sign-up typo can be fixed straight away).
 * - Same name in another case: only updates how it is shown.
 * - Replacing a name: allowed when the last replacement is at least 7 days old; it then starts a new wait.
 */
export async function setAccountUsername(principal: NativePrincipal, raw: string, db: Database = prisma, now = new Date()): Promise<{ user: NativeAuthResult['user'] }> {
  if (principal.isAnonymous) throw new NativeAuthError(403, 'FORBIDDEN', 'Create an account to choose a username.')
  const check = checkUsernameFormat(raw)
  if (!check.ok) throw new NativeAuthError(400, 'BAD_REQUEST', 'Choose a different username.', { reason: check.reason })
  const select = { id: true, email: true, isAnonymous: true, username: true } as const
  try {
    const current = await db.user.findUnique({ where: { id: principal.userId }, select: { usernameKey: true, usernameChangedAt: true } })
    if (!current) throw new NativeAuthError(401, 'UNAUTHORIZED', 'The session is invalid or has expired. Sign in again.')
    const replacing = current.usernameKey !== null && current.usernameKey !== check.key
    if (replacing && current.usernameChangedAt && now.getTime() - current.usernameChangedAt.getTime() < USERNAME_CHANGE_COOLDOWN_MS) {
      throw tooSoon(new Date(current.usernameChangedAt.getTime() + USERNAME_CHANGE_COOLDOWN_MS))
    }
    // Guarded write: a concurrent change that moved the timestamp first wins, and this one reports the wait.
    const written = await db.user.updateMany({
      where: { id: principal.userId, usernameKey: current.usernameKey, usernameChangedAt: current.usernameChangedAt },
      data: { username: check.username, usernameKey: check.key, ...(replacing ? { usernameChangedAt: now } : {}) }
    })
    if (written.count === 0) {
      const latest = await db.user.findUnique({ where: { id: principal.userId }, select: { usernameChangedAt: true } })
      throw tooSoon(new Date((latest?.usernameChangedAt ?? now).getTime() + USERNAME_CHANGE_COOLDOWN_MS))
    }
    return { user: await db.user.findUniqueOrThrow({ where: { id: principal.userId }, select }) }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw usernameTaken()
    throw error
  }
}
