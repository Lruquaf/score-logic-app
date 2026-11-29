import { z } from 'zod'

import { commandIdSchema, identifierSchema, isoDateTimeSchema, openEnum, successEnvelopeSchema } from './common'

export const opaqueTokenSchema = z.string().min(32).max(4_096).regex(/^\S+$/)
/** Contract 1.4 username format: 3-20 letters, digits or underscore. Uniqueness and blocked names are checked by the server. */
export const usernameSchema = z.string().trim().regex(/^[A-Za-z0-9_]{3,20}$/, 'Use 3-20 letters, numbers or _.')
export const installationSecretSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Expected 32 random bytes encoded as base64url.')
export const nativeGuestRequestSchema = z.object({
  commandId: commandIdSchema,
  installationId: z.string().uuid().optional(),
  installationSecret: installationSecretSchema
}).strict()
export const guestBarrierSchema = z.object({ commandsSettled: z.literal(true), draftsSynced: z.literal(true) }).strict()
const credentialsShape = {
  commandId: commandIdSchema,
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
  guestRefreshToken: opaqueTokenSchema.optional(),
  guestBarrier: guestBarrierSchema.optional()
}
const requireGuestBarrier = (value: { guestRefreshToken?: string; guestBarrier?: z.infer<typeof guestBarrierSchema> }) =>
  !value.guestRefreshToken || Boolean(value.guestBarrier)
export const nativeLoginRequestSchema = z.object(credentialsShape).strict().refine(requireGuestBarrier, {
  path: ['guestBarrier'], message: 'Settle guest commands and sync drafts before merging.'
})
export const nativeRegisterRequestSchema = z.object({
  ...credentialsShape, password: z.string().min(8).max(128),
  // Contract 1.4: claimed with the account. Older clients omit it and choose one later.
  username: usernameSchema.optional()
}).strict().refine(requireGuestBarrier, {
  path: ['guestBarrier'], message: 'Settle guest commands and sync drafts before merging.'
})
export const nativeRefreshRequestSchema = z.object({
  commandId: commandIdSchema, refreshToken: opaqueTokenSchema
}).strict()
export const nativeLogoutRequestSchema = z.object({
  refreshToken: opaqueTokenSchema.optional()
}).strict()
export const nativeMergeRequestSchema = z.object({
  commandId: commandIdSchema, guestRefreshToken: opaqueTokenSchema, guestBarrier: guestBarrierSchema
}).strict()
export const nativeUserSchema = z.object({
  id: identifierSchema, email: z.string().email().nullable(), isAnonymous: z.boolean(),
  // Contract 1.4: null until the player chooses one; stripped for older clients.
  username: z.string().min(3).max(20).nullable().optional()
})
export const nativeSessionSchema = z.object({
  id: z.string().uuid(), accessToken: opaqueTokenSchema, refreshToken: opaqueTokenSchema,
  accessTokenExpiresAt: isoDateTimeSchema, refreshTokenExpiresAt: isoDateTimeSchema
})
export const anonymousMergeSchema = z.object({
  status: openEnum(['merged', 'already_merged', 'skipped'] as const), sourceUserId: identifierSchema,
  targetUserId: identifierSchema, affectedPuzzleCount: z.number().int().min(0),
  movedAttemptCount: z.number().int().min(0), movedSubmissionCount: z.number().int().min(0)
})
export const nativeSessionDataSchema = z.object({
  user: nativeUserSchema, session: nativeSessionSchema, merge: anonymousMergeSchema.optional()
})
export const nativeSessionResponseSchema = successEnvelopeSchema(nativeSessionDataSchema)
export const nativeLogoutResponseSchema = successEnvelopeSchema(z.object({ revoked: z.literal(true) }))
export const nativeMergeResponseSchema = successEnvelopeSchema(z.object({ merge: anonymousMergeSchema }))
export const deleteAccountRequestSchema = z.object({
  commandId: commandIdSchema.optional(), deletionSecret: installationSecretSchema.optional(),
  confirmation: z.literal('DELETE'), password: z.string().min(1).max(128).optional()
}).strict().refine(value => Boolean(value.commandId) === Boolean(value.deletionSecret), { message: 'Provide both deletion command and recovery secret.' })
export const deleteAccountDataSchema = z.object({ deleted: z.literal(true) })
export const deleteAccountResponseSchema = successEnvelopeSchema(deleteAccountDataSchema)

export const USERNAME_REJECTION_VALUES = ['INVALID', 'RESERVED', 'TAKEN'] as const
export const usernameRejectionSchema = openEnum(USERNAME_REJECTION_VALUES)
export const usernameAvailabilitySchema = z.object({ available: z.boolean(), reason: usernameRejectionSchema.optional() })
export const usernameAvailabilityResponseSchema = successEnvelopeSchema(usernameAvailabilitySchema)
export const setUsernameRequestSchema = z.object({ username: z.string().max(64) }).strict()
export const setUsernameDataSchema = z.object({ user: nativeUserSchema })
export const setUsernameResponseSchema = successEnvelopeSchema(setUsernameDataSchema)

export type NativeGuestRequest = z.infer<typeof nativeGuestRequestSchema>
export type NativeLoginRequest = z.infer<typeof nativeLoginRequestSchema>
export type NativeRegisterRequest = z.infer<typeof nativeRegisterRequestSchema>
export type NativeRefreshRequest = z.infer<typeof nativeRefreshRequestSchema>
export type NativeSessionData = z.infer<typeof nativeSessionDataSchema>
export type NativeUser = z.infer<typeof nativeUserSchema>
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>
