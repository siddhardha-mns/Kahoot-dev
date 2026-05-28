import { addParticipant, getParticipantsList } from '@/lib/gameStore'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const body = await request.json()
  const { name } = body

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return Response.json({ error: 'Name is required.' }, { status: 400 })
  }

  if (name.trim().length > 20) {
    return Response.json({ error: 'Name must be 20 characters or less.' }, { status: 400 })
  }

  const result = addParticipant(name.trim())

  if (result.error) {
    return Response.json({ error: result.error }, { status: 400 })
  }

  return Response.json({ id: result.id, name: name.trim() })
}

export async function GET() {
  return Response.json(getParticipantsList())
}
