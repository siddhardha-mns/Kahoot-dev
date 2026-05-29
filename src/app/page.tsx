'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import dynamic from 'next/dynamic'

const SpiralAnimation = dynamic(
  () => import('@/components/SpiralAnimation').then(mod => ({ default: mod.SpiralAnimation })),
  { ssr: false }
)

type Phase = 'intro' | 'join' | 'waiting' | 'question' | 'answered' | 'leaderboard' | 'finished' | 'not-ready'

interface ParticipantInfo {
  id: string
  name: string
  score: number
}

interface QuestionData {
  id: string
  text: string
  options: string[]
}

interface LeaderboardEntry {
  id: string
  name: string
  score: number
  lastAnswer?: { correct: boolean; points: number; timeTakenMs: number }
}

export default function ParticipantPage() {
  const [phase, setPhase] = useState<Phase>('intro')
  const [playerName, setPlayerName] = useState('')
  const [playerId, setPlayerId] = useState('')
  const [participants, setParticipants] = useState<ParticipantInfo[]>([])
  const [participantCount, setParticipantCount] = useState(0)
  const [currentQuestion, setCurrentQuestion] = useState<QuestionData | null>(null)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [totalQuestions, setTotalQuestions] = useState(0)
  const [timeLeft, setTimeLeft] = useState(10)
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null)
  const [answerResult, setAnswerResult] = useState<{ correct: boolean; points: number } | null>(null)
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
  const [correctAnswer, setCorrectAnswer] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [joining, setJoining] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const questionStartTimeRef = useRef(0)
  const questionDurationRef = useRef(10000)
  const eventSourceRef = useRef<EventSource | null>(null)

  // Handle intro animation complete
  const handleIntroComplete = useCallback(() => {
    // Check if game is in lobby
    fetch('/api/quiz')
      .then(r => r.json())
      .then(data => {
        if (data.phase === 'lobby') {
          setPhase('join')
        } else {
          setPhase('not-ready')
        }
      })
      .catch(() => setPhase('not-ready'))
  }, [])

  // Poll for game status when not ready
  useEffect(() => {
    if (phase !== 'not-ready') return

    const interval = setInterval(() => {
      fetch('/api/quiz')
        .then(r => r.json())
        .then(data => {
          if (data.phase === 'lobby') {
            setPhase('join')
          }
        })
        .catch(() => {})
    }, 2000)

    return () => clearInterval(interval)
  }, [phase])

  // SSE connection
  useEffect(() => {
    if (!playerId) return

    const es = new EventSource('/api/events')
    eventSourceRef.current = es

    es.addEventListener('question', (e) => {
      const data = JSON.parse(e.data)
      setCurrentQuestion(data.question)
      setQuestionIndex(data.questionIndex)
      setTotalQuestions(data.totalQuestions)
      questionStartTimeRef.current = data.startTime
      questionDurationRef.current = data.duration
      setTimeLeft(data.duration / 1000)
      setSelectedAnswer(null)
      setAnswerResult(null)
      setCorrectAnswer(null)
      setPhase('question')
    })

    es.addEventListener('leaderboard', (e) => {
      const data = JSON.parse(e.data)
      setLeaderboard(data.leaderboard || [])
      if (data.correctAnswer !== undefined) {
        setCorrectAnswer(data.correctAnswer)
      }
      setPhase('leaderboard')
    })

    es.addEventListener('phase', (e) => {
      const data = JSON.parse(e.data)
      if (data.phase === 'finished') {
        setPhase('finished')
      }
    })

    es.addEventListener('participants', (e) => {
      const data = JSON.parse(e.data)
      setParticipants(data.participants || [])
      setParticipantCount(data.count || 0)
    })

    return () => {
      es.close()
      eventSourceRef.current = null
    }
  }, [playerId])

  // Timer countdown
  useEffect(() => {
    if (phase !== 'question') {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
      return
    }

    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - questionStartTimeRef.current
      const remaining = Math.max(0, (questionDurationRef.current - elapsed) / 1000)
      setTimeLeft(remaining)

      if (remaining <= 0) {
        if (timerRef.current) clearInterval(timerRef.current)
      }
    }, 100)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [phase])

  // Join game
  const handleJoin = async () => {
    if (!playerName.trim()) return
    setJoining(true)
    setError('')

    try {
      const res = await fetch('/api/participants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: playerName.trim() }),
      })
      const data = await res.json()

      if (data.error) {
        setError(data.error)
        setJoining(false)
        return
      }

      setPlayerId(data.id)
      setPhase('waiting')

      // Fetch current participants
      const pRes = await fetch('/api/participants')
      const pData = await pRes.json()
      setParticipants(pData.participants || [])
      setParticipantCount(pData.count || 0)
    } catch {
      setError('Failed to join. Please try again.')
    }
    setJoining(false)
  }

  // Submit answer
  const handleAnswer = async (optionIndex: number) => {
    if (selectedAnswer !== null || !currentQuestion) return
    setSelectedAnswer(optionIndex)

    try {
      const res = await fetch('/api/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantId: playerId,
          questionId: currentQuestion.id,
          optionIndex,
        }),
      })
      const data = await res.json()

      if (!data.error) {
        setAnswerResult({ correct: data.correct, points: data.points })
      }
    } catch {
      // Silently fail
    }
    setPhase('answered')
  }

  // Get player's score from leaderboard
  const myScore = leaderboard.find(p => p.id === playerId)?.score ?? 0
  const myRank = leaderboard.findIndex(p => p.id === playerId) + 1

  const answerColors = ['answer-red', 'answer-blue', 'answer-green', 'answer-orange']
  const answerIcons = ['▲', '◆', '●', '■']

  // ---- RENDER ----

  // Intro animation
  if (phase === 'intro') {
    return (
      <main className="w-screen h-screen bg-black overflow-hidden">
        <SpiralAnimation
          showBranding={true}
          duration={4000}
          onComplete={handleIntroComplete}
        />
      </main>
    )
  }

  // Not ready — waiting for host to create quiz
  if (phase === 'not-ready') {
    return (
      <main className="w-screen h-screen bg-black flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="glass-card p-6 sm:p-10 max-w-md w-full text-center animate-scale-in">
          <div className="text-5xl mb-6">⏳</div>
          <h2 className="text-2xl font-bold mb-3">Hang Tight!</h2>
          <p className="text-white/50 mb-6">
            The host hasn&apos;t set up a quiz yet.<br />
            This page will update automatically.
          </p>
          <div className="flex items-center justify-center gap-2 text-white/30">
            <div className="w-2 h-2 rounded-full bg-white/30 animate-pulse" />
            <span className="text-sm">Waiting for host</span>
          </div>
        </div>
      </main>
    )
  }

  // Join phase
  if (phase === 'join') {
    return (
      <main className="w-screen h-screen bg-black flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="glass-card p-6 sm:p-10 max-w-md w-full animate-scale-in">
          <h1 className="text-3xl font-bold text-center mb-2">Join the Quiz</h1>
          <p className="text-white/40 text-center mb-8 text-sm">
            FreshGradPrep × DevCatalyst
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleJoin()
            }}
          >
            <input
              type="text"
              className="glow-input mb-4"
              placeholder="Enter your name..."
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={20}
              autoFocus
            />

            {error && (
              <p className="text-red-400 text-sm mb-4 text-center">{error}</p>
            )}

            <button
              type="submit"
              className="btn-primary w-full"
              disabled={!playerName.trim() || joining}
            >
              {joining ? 'Joining...' : 'Join Game'}
            </button>
          </form>
        </div>
      </main>
    )
  }

  // Waiting room
  if (phase === 'waiting') {
    return (
      <main className="w-screen h-screen bg-black flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="glass-card p-6 sm:p-10 max-w-lg w-full animate-scale-in">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-bold mb-2">You&apos;re in!</h2>
            <p className="text-white/40 text-sm">
              Waiting for the host to start the game
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 mb-8">
            <div className="glass-card px-5 py-3 text-center">
              <div className="text-3xl font-bold">{participantCount}</div>
              <div className="text-white/40 text-xs mt-1">Players</div>
            </div>
          </div>

          <div className="mb-6">
            <h3 className="text-sm text-white/30 uppercase tracking-wider mb-3">Players joined</h3>
            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
              {participants.map((p) => (
                <span
                  key={p.id}
                  className={`participant-pill ${p.id === playerId ? 'border-white/40 bg-white/10' : ''}`}
                >
                  {p.id === playerId && <span className="text-xs">👤</span>}
                  {p.name}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 text-white/30">
            <div className="w-2 h-2 rounded-full bg-white/30 animate-pulse" />
            <span className="text-sm">Waiting for host to start</span>
          </div>
        </div>
      </main>
    )
  }

  // Question phase
  if (phase === 'question') {
    const timerPercent = (timeLeft / (questionDurationRef.current / 1000)) * 100

    return (
      <main className="w-screen h-screen bg-black flex flex-col p-3 sm:p-4 md:p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <span className="text-white/40 text-sm">
            Q{questionIndex + 1}/{totalQuestions}
          </span>
          <div className="flex items-center gap-2">
            <span className={`text-2xl font-bold font-mono ${timeLeft <= 3 ? 'text-red-400' : 'text-white'}`}>
              {Math.ceil(timeLeft)}
            </span>
            <span className="text-white/40 text-sm">sec</span>
          </div>
        </div>

        {/* Timer bar */}
        <div className="timer-bar-container mb-6">
          <div className="timer-bar" style={{ width: `${timerPercent}%` }} />
        </div>

        {/* Question */}
        <div className="flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto w-full">
          <h2 className="text-lg sm:text-xl md:text-3xl font-bold text-center mb-4 sm:mb-8 animate-scale-in">
            {currentQuestion?.text}
          </h2>

          {/* Answer grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 w-full">
            {currentQuestion?.options.map((option, i) => (
              <button
                key={i}
                className={`answer-btn ${answerColors[i]} ${selectedAnswer === i ? 'selected' : ''}`}
                onClick={() => handleAnswer(i)}
                disabled={selectedAnswer !== null || timeLeft <= 0}
              >
                <span className="mr-3 text-lg opacity-70">{answerIcons[i]}</span>
                {option}
              </button>
            ))}
          </div>
        </div>
      </main>
    )
  }

  // Answered — waiting for leaderboard
  if (phase === 'answered') {
    return (
      <main className="w-screen h-screen bg-black flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="glass-card p-6 sm:p-10 max-w-md w-full text-center animate-scale-in">
          {answerResult ? (
            <>
              <div className="text-6xl mb-4">
                {answerResult.correct ? '✅' : '❌'}
              </div>
              <h2 className="text-2xl font-bold mb-2">
                {answerResult.correct ? 'Correct!' : 'Wrong!'}
              </h2>
              {answerResult.correct && (
                <p className="text-green-400 text-lg font-semibold">
                  +{answerResult.points} points
                </p>
              )}
            </>
          ) : (
            <>
              <div className="text-5xl mb-4">🎯</div>
              <h2 className="text-xl font-bold mb-2">Answer Submitted!</h2>
            </>
          )}
          <p className="text-white/40 text-sm mt-4">
            Waiting for everyone to answer...
          </p>
        </div>
      </main>
    )
  }

  // Leaderboard
  if (phase === 'leaderboard' || phase === 'finished') {
    return (
      <main className="w-screen h-screen bg-black flex flex-col items-center p-3 sm:p-4 md:p-6 overflow-y-auto">
        <div className="max-w-lg w-full">
          {/* Answer reveal */}
          {correctAnswer !== null && currentQuestion && phase === 'leaderboard' && (
            <div className="glass-card p-5 mb-6 animate-scale-in text-center">
              <p className="text-white/40 text-xs uppercase tracking-wider mb-2">Correct Answer</p>
              <p className="text-lg font-semibold text-green-400">
                {answerIcons[correctAnswer]} {currentQuestion.options[correctAnswer]}
              </p>
            </div>
          )}

          {/* My result */}
          <div className="glass-card p-5 mb-6 text-center animate-scale-in">
            <h2 className="text-xl font-bold mb-1">
              {phase === 'finished' ? '🏆 Final Results' : 'Leaderboard'}
            </h2>
            <p className="text-white/40 text-sm">
              Your rank: <span className="text-white font-bold">#{myRank}</span>
              {' · '}
              Score: <span className="text-white font-bold">{myScore}</span>
            </p>
          </div>

          {/* Leaderboard rows */}
          <div className="flex flex-col gap-2">
            {leaderboard.map((entry, i) => (
              <div
                key={entry.id}
                className={`leaderboard-row ${entry.id === playerId ? 'border-white/30' : ''}`}
                style={{ animationDelay: `${i * 0.08}s` }}
              >
                <span className="text-lg font-bold w-8 text-center">
                  {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`}
                </span>
                <span className="flex-1 font-medium truncate">
                  {entry.name}
                  {entry.id === playerId && (
                    <span className="text-xs text-white/40 ml-2">(You)</span>
                  )}
                </span>
                <div className="text-right">
                  <span className="font-bold font-mono text-white/80">{entry.score} pts</span>
                  {entry.lastAnswer && phase === 'leaderboard' && (
                    <div className="text-xs whitespace-nowrap mt-0.5">
                      {entry.lastAnswer.correct ? (
                        <span className="text-green-400">+{entry.lastAnswer.points} pts in {(entry.lastAnswer.timeTakenMs / 1000).toFixed(1)}s</span>
                      ) : (
                        <span className="text-red-400/60">+0 pts in {(entry.lastAnswer.timeTakenMs / 1000).toFixed(1)}s</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {phase === 'leaderboard' && (
            <p className="text-white/30 text-sm text-center mt-6 animate-pulse">
              Next question coming up...
            </p>
          )}
        </div>
      </main>
    )
  }

  return null
}
