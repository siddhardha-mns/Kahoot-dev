// In-memory game state singleton
import {
  generateSessionId, getSessionId,
  logQuizToSheet, logParticipantToSheet,
  logAnswerToSheet, logSessionToSheet,
  logFinalResultsToSheet,
} from './sheetsLogger'

export interface Question {
  id: string
  text: string
  options: string[]
  correctIndex: number
}

export interface Participant {
  id: string
  name: string
  score: number
  joinedAt: number
  answers: Record<string, { optionIndex: number; timestamp: number; correct: boolean; points: number; timeTakenMs: number }>
}

export type GamePhase = 'idle' | 'lobby' | 'question' | 'leaderboard' | 'finished'

export interface GameState {
  phase: GamePhase
  quiz: Question[]
  participants: Map<string, Participant>
  currentQuestionIndex: number
  questionStartTime: number
  questionDuration: number // ms
  hostToken: string | null
}

// SSE listener management
type SSEListener = (data: string) => void
const sseListeners: Set<SSEListener> = new Set()

export function addSSEListener(listener: SSEListener) {
  sseListeners.add(listener)
}

export function removeSSEListener(listener: SSEListener) {
  sseListeners.delete(listener)
}

function broadcast(event: string, data: unknown) {
  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const listener of sseListeners) {
    try {
      listener(message)
    } catch {
      sseListeners.delete(listener)
    }
  }
}

// Global game state (singleton)
const gameState: GameState = {
  phase: 'idle',
  quiz: [],
  participants: new Map(),
  currentQuestionIndex: -1,
  questionStartTime: 0,
  questionDuration: 10000, // 10 seconds
  hostToken: null,
}

// Hardcoded credentials
const HOST_USERNAME = 'admin'
const HOST_PASSWORD = 'kahoot123'

// Timer reference
let questionTimer: ReturnType<typeof setTimeout> | null = null

// ---- Auth ----
export function authenticateHost(username: string, password: string): string | null {
  if (username === HOST_USERNAME && password === HOST_PASSWORD) {
    const token = 'host-' + Date.now() + '-' + Math.random().toString(36).slice(2)
    gameState.hostToken = token
    return token
  }
  return null
}

export function verifyHostToken(token: string): boolean {
  return gameState.hostToken === token
}

// ---- Quiz ----
export function saveQuiz(questions: Question[]): void {
  gameState.quiz = questions
  gameState.phase = 'lobby'
  gameState.currentQuestionIndex = -1
  gameState.participants.clear()
  broadcast('phase', { phase: 'lobby', questionCount: questions.length })

  // Log quiz to Google Sheets
  generateSessionId()
  logQuizToSheet(questions.map(q => ({ text: q.text, options: q.options, correctIndex: q.correctIndex })))
}

export function getQuizInfo() {
  return {
    questionCount: gameState.quiz.length,
    phase: gameState.phase,
  }
}

// ---- Participants ----
export function addParticipant(name: string): { id: string; error?: string } {
  if (gameState.phase !== 'lobby') {
    return { id: '', error: 'Game is not accepting participants right now.' }
  }

  // Check for duplicate names
  for (const p of gameState.participants.values()) {
    if (p.name.toLowerCase() === name.toLowerCase()) {
      return { id: '', error: 'Name already taken. Please choose another.' }
    }
  }

  const id = 'p-' + Date.now() + '-' + Math.random().toString(36).slice(2)
  const participant: Participant = {
    id,
    name,
    score: 0,
    joinedAt: Date.now(),
    answers: {},
  }
  gameState.participants.set(id, participant)

  const participantsList = getParticipantsList()
  broadcast('participants', participantsList)

  // Log participant to Google Sheets
  logParticipantToSheet(id, name, participant.joinedAt)

  return { id }
}

export function getParticipantsList() {
  const list = Array.from(gameState.participants.values()).map(p => ({
    id: p.id,
    name: p.name,
    score: p.score,
  }))
  return { participants: list, count: list.length }
}

// ---- Game Control ----
export function startGame(): { error?: string } {
  if (gameState.phase !== 'lobby') {
    return { error: 'Game is not in lobby phase.' }
  }
  if (gameState.quiz.length === 0) {
    return { error: 'No quiz questions available.' }
  }
  if (gameState.participants.size === 0) {
    return { error: 'No participants have joined.' }
  }

  gameState.phase = 'question'
  gameState.currentQuestionIndex = 0
  sendCurrentQuestion()

  // Log session start to Google Sheets
  logSessionToSheet(gameState.quiz.length, gameState.participants.size)

  return {}
}

function sendCurrentQuestion() {
  if (gameState.currentQuestionIndex >= gameState.quiz.length) {
    gameState.phase = 'finished'
    broadcast('phase', { phase: 'finished' })
    broadcast('leaderboard', getLeaderboard())
    // Log final results
    logFinalResultsToSheet(
      getLeaderboard().leaderboard.map(p => ({ name: p.name, score: p.score }))
    )
    return
  }

  const q = gameState.quiz[gameState.currentQuestionIndex]
  gameState.questionStartTime = Date.now()
  gameState.phase = 'question'

  broadcast('question', {
    phase: 'question',
    questionIndex: gameState.currentQuestionIndex,
    totalQuestions: gameState.quiz.length,
    question: {
      id: q.id,
      text: q.text,
      options: q.options,
    },
    duration: gameState.questionDuration,
    startTime: gameState.questionStartTime,
  })

  // Auto-advance to leaderboard after timer expires
  if (questionTimer) clearTimeout(questionTimer)
  questionTimer = setTimeout(() => {
    showLeaderboard()
  }, gameState.questionDuration + 500) // +500ms buffer
}

export function showLeaderboard() {
  if (questionTimer) {
    clearTimeout(questionTimer)
    questionTimer = null
  }

  // Calculate scores for current question
  const q = gameState.quiz[gameState.currentQuestionIndex]
  if (!q) return

  gameState.phase = 'leaderboard'
  const leaderboard = getLeaderboard()
  broadcast('phase', { phase: 'leaderboard' })
  broadcast('leaderboard', {
    ...leaderboard,
    questionIndex: gameState.currentQuestionIndex,
    totalQuestions: gameState.quiz.length,
    correctAnswer: q.correctIndex,
  })
}

export function nextQuestion(): { error?: string } {
  gameState.currentQuestionIndex++
  if (gameState.currentQuestionIndex >= gameState.quiz.length) {
    gameState.phase = 'finished'
    broadcast('phase', { phase: 'finished' })
    broadcast('leaderboard', getLeaderboard())
    // Log final results
    logFinalResultsToSheet(
      getLeaderboard().leaderboard.map(p => ({ name: p.name, score: p.score }))
    )
    return {}
  }
  sendCurrentQuestion()
  return {}
}

function getLeaderboard() {
  const list = Array.from(gameState.participants.values())
    .map(p => ({
      id: p.id,
      name: p.name,
      score: p.score,
      lastAnswer: p.answers[gameState.quiz[gameState.currentQuestionIndex]?.id],
    }))
    .sort((a, b) => b.score - a.score)

  return { leaderboard: list }
}

// ---- Answers ----
export function submitAnswer(
  participantId: string,
  questionId: string,
  optionIndex: number
): { error?: string; correct?: boolean; points?: number } {
  if (gameState.phase !== 'question') {
    return { error: 'Not accepting answers right now.' }
  }

  const participant = gameState.participants.get(participantId)
  if (!participant) {
    return { error: 'Participant not found.' }
  }

  const q = gameState.quiz[gameState.currentQuestionIndex]
  if (!q || q.id !== questionId) {
    return { error: 'Invalid question.' }
  }

  // Check if already answered
  if (participant.answers[questionId]) {
    return { error: 'Already answered this question.' }
  }

  const timestamp = Date.now()
  const timeTaken = timestamp - gameState.questionStartTime
  const correct = optionIndex === q.correctIndex

  // Score: max 10 points, decreasing with time. 0 if wrong.
  let points = 0
  if (correct) {
    const timeRatio = Math.max(0, 1 - timeTaken / gameState.questionDuration)
    points = Math.round(5 + 5 * timeRatio) // 5-10 points based on speed
  }

  participant.answers[questionId] = {
    optionIndex,
    timestamp,
    correct,
    points,
    timeTakenMs: timeTaken,
  }
  participant.score += points

  // Log answer to Google Sheets
  logAnswerToSheet({
    participantName: participant.name,
    questionIndex: gameState.currentQuestionIndex,
    questionText: q.text,
    selectedOption: q.options[optionIndex] || '',
    selectedIndex: optionIndex,
    correctOption: q.options[q.correctIndex] || '',
    correctIndex: q.correctIndex,
    isCorrect: correct,
    timeTakenMs: timeTaken,
    points,
  })

  // Broadcast answer count
  const answeredCount = Array.from(gameState.participants.values()).filter(
    p => p.answers[questionId]
  ).length
  broadcast('answerCount', {
    answeredCount,
    totalParticipants: gameState.participants.size,
  })

  return { correct, points }
}

// ---- State Query ----
export function getGameState() {
  const q = gameState.currentQuestionIndex >= 0 && gameState.currentQuestionIndex < gameState.quiz.length
    ? gameState.quiz[gameState.currentQuestionIndex]
    : null

  return {
    phase: gameState.phase,
    currentQuestionIndex: gameState.currentQuestionIndex,
    totalQuestions: gameState.quiz.length,
    participantCount: gameState.participants.size,
    currentQuestion: q
      ? {
          id: q.id,
          text: q.text,
          options: q.options,
          correctIndex: gameState.phase === 'leaderboard' || gameState.phase === 'finished' ? q.correctIndex : undefined,
        }
      : null,
    questionStartTime: gameState.questionStartTime,
    questionDuration: gameState.questionDuration,
    leaderboard: (gameState.phase === 'leaderboard' || gameState.phase === 'finished')
      ? getLeaderboard().leaderboard
      : undefined,
  }
}

// ---- Reset ----
export function resetGame() {
  if (questionTimer) {
    clearTimeout(questionTimer)
    questionTimer = null
  }
  gameState.phase = 'idle'
  gameState.quiz = []
  gameState.participants.clear()
  gameState.currentQuestionIndex = -1
  gameState.questionStartTime = 0
  broadcast('phase', { phase: 'idle' })
}
