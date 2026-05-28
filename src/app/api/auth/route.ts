import { authenticateHost } from '@/lib/gameStore'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const body = await request.json()
  const { username, password } = body

  if (!username || !password) {
    return Response.json({ error: 'Username and password required.' }, { status: 400 })
  }

  const token = authenticateHost(username, password)
  if (!token) {
    return Response.json({ error: 'Invalid credentials.' }, { status: 401 })
  }

  return Response.json({ token })
}
