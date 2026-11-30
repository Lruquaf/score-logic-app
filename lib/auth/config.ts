import type { NextAuthConfig } from 'next-auth'
import type { NextRequest } from 'next/server'
import Credentials from 'next-auth/providers/credentials'
import { cookies } from 'next/headers'
import { PrismaAdapter } from '@auth/prisma-adapter'

import { ANON_COOKIE, getAnonymousCookieValue, mergeAnonymousProgress } from '@/lib/auth/anonymous'
import { AnonymousMergeConflictError } from '@/lib/auth/anonymousMerge'
import { getAuthSecret } from '@/lib/auth/env'
import { normalizeEmail, verifyPassword } from '@/lib/auth/password'
import { prisma } from '@/lib/db/prisma'
import { isLoginLocked, RateLimitBackendUnavailableError, recordLoginFailure } from '@/lib/security/rate-limit'

async function clearStaleAnonymousCookie() {
  try {
    ;(await cookies()).delete(ANON_COOKIE)
  } catch {
    // Outside a route handler there is no response; the next session request clears it.
  }
}

export function buildAuthConfig(request?: NextRequest): NextAuthConfig {
  const providers: NonNullable<NextAuthConfig['providers']> = [
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' }
      },
      async authorize(credentials) {
        const email = normalizeEmail(credentials?.email)
        const password = typeof credentials?.password === 'string' ? credentials.password : ''

        if (!email || !password) {
          return null
        }

        try {
          if (await isLoginLocked(email)) return null
        } catch (error) {
          if (error instanceof RateLimitBackendUnavailableError) return null
          throw error
        }

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            image: true,
            passwordHash: true
          }
        })

        // Verify first: a missing user still pays for one scrypt run.
        if (!(await verifyPassword(password, user?.passwordHash)) || !user) {
          await recordLoginFailure(email).catch(() => undefined)
          return null
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image
        }
      }
    })
  ]
  return {
    adapter: PrismaAdapter(prisma),
    secret: getAuthSecret(),
    providers,
    session: {
      strategy: 'jwt'
    },
    callbacks: {
      async signIn({ user }) {
        const anonymousUserId = request ? getAnonymousCookieValue(request) : null

        if (!anonymousUserId || !user.id || anonymousUserId === user.id) {
          return true
        }

        try {
          await mergeAnonymousProgress(anonymousUserId, user.id)
        } catch (error) {
          // A stale guest cookie already merged into another account must not block sign-in.
          if (!(error instanceof AnonymousMergeConflictError)) throw error
          await clearStaleAnonymousCookie()
        }

        return true
      },
      async jwt({ token, user }) {
        if (user?.id) {
          token.userId = user.id
        } else {
          const id = typeof token.userId === 'string' ? token.userId : token.sub
          if (!id || !await prisma.user.findUnique({ where: { id }, select: { id: true } })) return null
        }

        return token
      },
      async session({ session, token }) {
        const resolvedUserId =
          typeof token.userId === 'string'
            ? token.userId
            : typeof token.sub === 'string'
              ? token.sub
              : null

        if (!resolvedUserId) {
          return session
        }

        session.user = {
          ...session.user,
          id: resolvedUserId
        }

        return session
      }
    },
    pages: {
      signIn: '/login',
      error: '/login'
    }
  }
}
