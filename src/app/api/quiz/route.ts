import { saveQuiz, getQuizInfo, verifyHostToken } from '@/lib/gameStore'
import type { Question } from '@/lib/gameStore'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const authHeader = request.headers.get('Authorization')
  const token = authHeader?.replace('Bearer ', '')

  if (!token || !verifyHostToken(token)) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  const body = await request.json()
  const { questions } = body as { questions: Question[] }

  if (!questions || !Array.isArray(questions) || questions.length === 0) {
    return Response.json({ error: 'At least one question is required.' }, { status: 400 })
  }

  // Validate questions
  for (const q of questions) {
    if (!q.text || !q.options || q.options.length !== 4 || q.correctIndex === undefined) {
      return Response.json({ error: 'Each question must have text, 4 options, and a correctIndex.' }, { status: 400 })
    }
  }

  // Assign IDs
  const questionsWithIds = questions.map((q, i) => ({
    ...q,
    id: q.id || `q-${i}-${Date.now()}`,
  }))

  saveQuiz(questionsWithIds)

  return Response.json({ success: true, questionCount: questionsWithIds.length })
}

export async function GET() {
  return Response.json(getQuizInfo())
}
