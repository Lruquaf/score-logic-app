import type { NextRequest } from 'next/server'
export const runtime = 'nodejs'
import { changeUsername, checkUsername } from '@/lib/services/mobile-api'
export async function GET(request: NextRequest) { return checkUsername(request) }
export async function POST(request: NextRequest) { return changeUsername(request) }
