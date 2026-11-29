import { Prisma, type PrismaClient } from '@prisma/client'

import { NativeAuthError, usernameTaken, type NativeAuthResult, type NativePrincipal } from '@/lib/auth/native/service'
import { checkUsernameFormat, type UsernameRejection } from '@/lib/auth/username'
import { prisma } from '@/lib/db/prisma'

type Database = Pick<PrismaClient, 'user'>

/** Availability for the sign-up and change forms. The caller's own current name counts as available. */
export async function usernameAvailability(principal: NativePrincipal, raw: string, db: Database = prisma): Promise<{ available: boolean; reason?: UsernameRejection }> {
  const check = checkUsernameFormat(raw)
  if (!check.ok) return { available: false, reason: check.reason }
  const holder = await db.user.findUnique({ where: { usernameKey: check.key }, select: { id: true } })
  return holder && holder.id !== principal.userId ? { available: false, reason: 'TAKEN' } : { available: true }
}

/** Sets or changes an account's username. The old name is free at once; the same name (any case) only updates how it is shown. */
export async function setAccountUsername(principal: NativePrincipal, raw: string, db: Database = prisma): Promise<{ user: NativeAuthResult['user'] }> {
  if (principal.isAnonymous) throw new NativeAuthError(403, 'FORBIDDEN', 'Create an account to choose a username.')
  const check = checkUsernameFormat(raw)
  if (!check.ok) throw new NativeAuthError(400, 'BAD_REQUEST', 'Choose a different username.', { reason: check.reason })
  try {
    const user = await db.user.update({
      where: { id: principal.userId },
      data: { username: check.username, usernameKey: check.key },
      select: { id: true, email: true, isAnonymous: true, username: true }
    })
    return { user }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw usernameTaken()
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new NativeAuthError(401, 'UNAUTHORIZED', 'The session is invalid or has expired. Sign in again.')
    throw error
  }
}
