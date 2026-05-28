/**
 * Google Sheets integration via Apps Script Web App.
 * Sends quiz data, participant info, answers, and results to Google Sheets.
 *
 * Set GOOGLE_SCRIPT_URL in .env.local to enable logging.
 * If not set, all calls are silently skipped.
 */

const SCRIPT_URL = process.env.GOOGLE_SCRIPT_URL || 'https://script.google.com/macros/s/AKfycbyWbDOmw2yuxCo0eTrIB2TvMWoGbTKoo-Ag42jjoQc9WyTtPyNiFeTpVCx2A8V9m5sz/exec'

// Session ID for grouping all data from one game session
let currentSessionId = ''

export function generateSessionId(): string {
  currentSessionId = 'session-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
  return currentSessionId
}

export function getSessionId(): string {
  return currentSessionId
}

async function postToSheet(payload: Record<string, unknown>): Promise<void> {
  if (!SCRIPT_URL) return // Silently skip if not configured

  try {
    await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch (err) {
    console.error('[Sheets] Failed to log data:', err)
  }
}

// ---- Logging Functions ----

export async function logQuizToSheet(questions: { text: string; options: string[]; correctIndex: number }[]) {
  await postToSheet({
    action: 'log_quiz',
    sessionId: currentSessionId,
    questions,
  })
}

export async function logParticipantToSheet(participantId: string, name: string, joinedAt: number) {
  await postToSheet({
    action: 'log_participant',
    sessionId: currentSessionId,
    participantId,
    name,
    joinedAt,
  })
}

export async function logAnswerToSheet(data: {
  participantName: string
  questionIndex: number
  questionText: string
  selectedOption: string
  selectedIndex: number
  correctOption: string
  correctIndex: number
  isCorrect: boolean
  timeTakenMs: number
  points: number
}) {
  await postToSheet({
    action: 'log_answer',
    sessionId: currentSessionId,
    ...data,
  })
}

export async function logSessionToSheet(questionCount: number, participantCount: number) {
  await postToSheet({
    action: 'log_session',
    sessionId: currentSessionId,
    questionCount,
    participantCount,
    startedAt: Date.now(),
  })
}

export async function logFinalResultsToSheet(leaderboard: { name: string; score: number }[]) {
  await postToSheet({
    action: 'log_final_results',
    sessionId: currentSessionId,
    leaderboard,
  })
}
