import type { NextRequest } from 'next/server'
import { handleD1SupabaseRequest } from '@/lib/sb-d1/handler'

export async function GET(request: NextRequest) {
  return handleD1SupabaseRequest(request)
}

export async function POST(request: NextRequest) {
  return handleD1SupabaseRequest(request)
}

export async function PUT(request: NextRequest) {
  return handleD1SupabaseRequest(request)
}

export async function PATCH(request: NextRequest) {
  return handleD1SupabaseRequest(request)
}

export async function DELETE(request: NextRequest) {
  return handleD1SupabaseRequest(request)
}

export async function OPTIONS(request: NextRequest) {
  return handleD1SupabaseRequest(request)
}

export async function HEAD(request: NextRequest) {
  return handleD1SupabaseRequest(request)
}
