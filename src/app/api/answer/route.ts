import { submitAnswer } from '@/lib/gameStore'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const body = await request.json()
  const { participantId, questionId, optionIndex } = body

  if (!participantId || !questionId || optionIndex === undefined) {
    return Response.json({ error: 'participantId, questionId, and optionIndex are required.' }, { status: 400 })
  }

  const result = submitAnswer(participantId, questionId, optionIndex)

  if (result.error) {
    return Response.json({ error: result.error }, { status: 400 })
  }

  return Response.json({ correct: result.correct, points: result.points })
}
