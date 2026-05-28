import { startGame, nextQuestion, showLeaderboard, resetGame, getGameState, verifyHostToken } from '@/lib/gameStore'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const authHeader = request.headers.get('Authorization')
  const token = authHeader?.replace('Bearer ', '')

  if (!token || !verifyHostToken(token)) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  const body = await request.json()
  const { action } = body

  switch (action) {
    case 'start': {
      const result = startGame()
      if (result.error) {
        return Response.json({ error: result.error }, { status: 400 })
      }
      return Response.json({ success: true })
    }
    case 'next-question': {
      const result = nextQuestion()
      if (result.error) {
        return Response.json({ error: result.error }, { status: 400 })
      }
      return Response.json({ success: true })
    }
    case 'show-leaderboard': {
      showLeaderboard()
      return Response.json({ success: true })
    }
    case 'reset': {
      resetGame()
      return Response.json({ success: true })
    }
    default:
      return Response.json({ error: 'Invalid action.' }, { status: 400 })
  }
}

export async function GET() {
  return Response.json(getGameState())
}
