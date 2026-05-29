'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { QUIZ_TEMPLATES, QuizTemplate } from '@/lib/templates'

type HostPhase = 'login' | 'builder' | 'lobby' | 'question' | 'leaderboard' | 'finished'

interface QuestionDraft {
  text: string
  options: string[]
  correctIndex: number
}

interface ParticipantInfo {
  id: string
  name: string
  score: number
}

interface LeaderboardEntry {
  id: string
  name: string
  score: number
  lastAnswer?: { correct: boolean; points: number; timeTakenMs: number }
}

export default function HostPage() {
  const [phase, setPhase] = useState<HostPhase>('login')
  const [token, setToken] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)

  // Quiz builder
  const [questions, setQuestions] = useState<QuestionDraft[]>([
    { text: '', options: ['', '', '', ''], correctIndex: 0 },
  ])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [customTemplates, setCustomTemplates] = useState<QuizTemplate[]>([])

  // Lobby
  const [participants, setParticipants] = useState<ParticipantInfo[]>([])
  const [participantCount, setParticipantCount] = useState(0)

  // Game
  const [currentQuestion, setCurrentQuestion] = useState<{
    id: string
    text: string
    options: string[]
    correctIndex?: number
  } | null>(null)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [totalQuestions, setTotalQuestions] = useState(0)
  const [timeLeft, setTimeLeft] = useState(10)
  const [answeredCount, setAnsweredCount] = useState(0)
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([])
  const [correctAnswer, setCorrectAnswer] = useState<number | null>(null)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const questionStartTimeRef = useRef(0)
  const questionDurationRef = useRef(10000)
  const eventSourceRef = useRef<EventSource | null>(null)

  // Login
  const handleLogin = async () => {
    setLoggingIn(true)
    setLoginError('')

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = await res.json()

      if (data.error) {
        setLoginError(data.error)
        setLoggingIn(false)
        return
      }

      setToken(data.token)
      setPhase('builder')
    } catch {
      setLoginError('Connection error. Please try again.')
    }
    setLoggingIn(false)
  }

  // Quiz builder
  const addQuestion = () => {
    setQuestions([...questions, { text: '', options: ['', '', '', ''], correctIndex: 0 }])
  }

  const loadTemplate = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const templateId = e.target.value
    if (!templateId) return
    const allTemplates = [...QUIZ_TEMPLATES, ...customTemplates]
    const template = allTemplates.find(t => t.id === templateId)
    if (template) {
      setQuestions(template.questions)
    }
  }

  const saveAsTemplate = () => {
    // Validate
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i]
      if (!q.text.trim()) {
        setSaveError(`Question ${i + 1} is missing text. Cannot save template.`)
        return
      }
      for (let j = 0; j < q.options.length; j++) {
        if (!q.options[j].trim()) {
          setSaveError(`Question ${i + 1}, Option ${j + 1} is empty. Cannot save template.`)
          return
        }
      }
    }

    const title = prompt('Enter a name for this template:')
    if (!title) return

    const newTemplate: QuizTemplate = {
      id: 'custom-' + Date.now(),
      title,
      description: 'Custom Template',
      questions: [...questions]
    }

    const updated = [...customTemplates, newTemplate]
    setCustomTemplates(updated)
    localStorage.setItem('kahoot_templates', JSON.stringify(updated))
    setSaveError('')
    alert('Template saved!')
  }

  const removeQuestion = (index: number) => {
    if (questions.length <= 1) return
    setQuestions(questions.filter((_, i) => i !== index))
  }

  const updateQuestion = (index: number, field: string, value: string | number) => {
    const updated = [...questions]
    if (field === 'text') {
      updated[index].text = value as string
    } else if (field === 'correctIndex') {
      updated[index].correctIndex = value as number
    }
    setQuestions(updated)
  }

  const updateOption = (qIndex: number, oIndex: number, value: string) => {
    const updated = [...questions]
    updated[qIndex].options[oIndex] = value
    setQuestions(updated)
  }

  const saveQuiz = async () => {
    // Validate
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i]
      if (!q.text.trim()) {
        setSaveError(`Question ${i + 1} is missing text.`)
        return
      }
      for (let j = 0; j < q.options.length; j++) {
        if (!q.options[j].trim()) {
          setSaveError(`Question ${i + 1}, Option ${j + 1} is empty.`)
          return
        }
      }
    }

    setSaving(true)
    setSaveError('')

    try {
      const res = await fetch('/api/quiz', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ questions }),
      })
      const data = await res.json()

      if (data.error) {
        setSaveError(data.error)
        setSaving(false)
        return
      }

      setTotalQuestions(data.questionCount)
      setPhase('lobby')
    } catch {
      setSaveError('Failed to save quiz.')
    }
    setSaving(false)
  }

  // SSE for real-time updates
  const connectSSE = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close()
    }

    const es = new EventSource('/api/events')
    eventSourceRef.current = es

    es.addEventListener('participants', (e) => {
      const data = JSON.parse(e.data)
      setParticipants(data.participants || [])
      setParticipantCount(data.count || 0)
    })

    es.addEventListener('question', (e) => {
      const data = JSON.parse(e.data)
      setCurrentQuestion(data.question)
      setQuestionIndex(data.questionIndex)
      setTotalQuestions(data.totalQuestions)
      questionStartTimeRef.current = data.startTime
      questionDurationRef.current = data.duration
      setTimeLeft(data.duration / 1000)
      setAnsweredCount(0)
      setCorrectAnswer(null)
      setPhase('question')
    })

    es.addEventListener('answerCount', (e) => {
      const data = JSON.parse(e.data)
      setAnsweredCount(data.answeredCount)
    })

    es.addEventListener('leaderboard', (e) => {
      const data = JSON.parse(e.data)
      setLeaderboard(data.leaderboard || [])
      if (data.correctAnswer !== undefined) {
        setCorrectAnswer(data.correctAnswer)
      }
      if (data.totalQuestions !== undefined) {
        setTotalQuestions(data.totalQuestions)
      }
    })

    es.addEventListener('phase', (e) => {
      const data = JSON.parse(e.data)
      if (data.phase === 'leaderboard') setPhase('leaderboard')
      if (data.phase === 'finished') setPhase('finished')
    })

    return () => es.close()
  }, [])

  useEffect(() => {
    if (phase === 'lobby' || phase === 'question' || phase === 'leaderboard') {
      const cleanup = connectSSE()
      return cleanup
    }
  }, [phase, connectSSE])

  // Load custom templates
  useEffect(() => {
    const stored = localStorage.getItem('kahoot_templates')
    if (stored) {
      try {
        setCustomTemplates(JSON.parse(stored))
      } catch (e) {
        // Ignore
      }
    }
  }, [])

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
    }, 100)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [phase])

  // Poll participants in lobby
  useEffect(() => {
    if (phase !== 'lobby') return

    // Initial fetch
    fetch('/api/participants')
      .then(r => r.json())
      .then(data => {
        setParticipants(data.participants || [])
        setParticipantCount(data.count || 0)
      })
      .catch(() => {})
  }, [phase])

  // Game control actions
  const gameAction = async (action: string) => {
    try {
      await fetch('/api/game', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      })
    } catch {
      // Silently fail
    }
  }

  const startGame = () => gameAction('start')
  const nextQuestion = () => gameAction('next-question')
  const resetGame = async () => {
    await gameAction('reset')
    setPhase('builder')
    setQuestions([{ text: '', options: ['', '', '', ''], correctIndex: 0 }])
    setParticipants([])
    setParticipantCount(0)
    setLeaderboard([])
  }

  const answerColors = ['answer-red', 'answer-blue', 'answer-green', 'answer-orange']
  const answerIcons = ['▲', '◆', '●', '■']

  // ---- RENDER ----

  // Login
  if (phase === 'login') {
    return (
      <main className="w-screen h-screen bg-black flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="glass-card p-6 sm:p-10 max-w-md w-full animate-scale-in">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-2">Host Login</h1>
            <p className="text-white/40 text-sm">FreshGradPrep × DevCatalyst</p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleLogin()
            }}
          >
            <input
              type="text"
              className="glow-input mb-3"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus
            />
            <input
              type="password"
              className="glow-input mb-4"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            {loginError && (
              <p className="text-red-400 text-sm mb-4 text-center">{loginError}</p>
            )}

            <button
              type="submit"
              className="btn-primary w-full"
              disabled={!username || !password || loggingIn}
            >
              {loggingIn ? 'Logging in...' : 'Login'}
            </button>
          </form>
        </div>
      </main>
    )
  }

  // Quiz builder
  if (phase === 'builder') {
    return (
      <main className="w-screen min-h-screen bg-black p-3 sm:p-4 md:p-8 pb-20">
        <div className="max-w-3xl mx-auto">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 sm:mb-8 gap-3 sm:gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold">Create Quiz</h1>
              <p className="text-white/40 text-xs sm:text-sm mt-1">{questions.length} question{questions.length !== 1 ? 's' : ''}</p>
            </div>
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button className="btn-ghost flex-1 sm:flex-none text-sm py-2" onClick={saveAsTemplate}>
                Save as Template
              </button>
              <button className="btn-primary text-sm sm:text-base px-4 sm:px-8 py-2 sm:py-3 flex-1 sm:flex-none" onClick={saveQuiz} disabled={saving}>
                {saving ? 'Saving...' : 'Save & Go Live'}
              </button>
            </div>
          </div>

          {saveError && (
            <div className="glass-card p-4 mb-6 border-red-500/30 text-red-400 text-sm">
              {saveError}
            </div>
          )}

          <div className="glass-card p-4 sm:p-6 mb-6">
            <label className="block text-white/50 text-sm font-medium mb-2">Load Template</label>
            <select
              className="glow-input w-full appearance-none bg-black/50"
              onChange={loadTemplate}
              defaultValue=""
            >
              <option value="" disabled>Select a predefined template...</option>
              <optgroup label="Built-in Templates">
                {QUIZ_TEMPLATES.map(t => (
                  <option key={t.id} value={t.id}>{t.title} - {t.description}</option>
                ))}
              </optgroup>
              {customTemplates.length > 0 && (
                <optgroup label="My Templates">
                  {customTemplates.map(t => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="flex flex-col gap-6">
            {questions.map((q, qi) => (
              <div key={qi} className="glass-card p-4 sm:p-6 animate-scale-in">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-white/50 text-sm font-medium">Question {qi + 1}</span>
                  {questions.length > 1 && (
                    <button
                      className="text-white/30 hover:text-red-400 text-sm transition-colors"
                      onClick={() => removeQuestion(qi)}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  className="glow-input mb-4"
                  placeholder="Enter your question..."
                  value={q.text}
                  onChange={(e) => updateQuestion(qi, 'text', e.target.value)}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {q.options.map((opt, oi) => (
                    <div key={oi} className="relative">
                      <input
                        type="text"
                        className={`glow-input pr-12 ${
                          q.correctIndex === oi ? 'border-green-500/50' : ''
                        }`}
                        placeholder={`Option ${oi + 1}`}
                        value={opt}
                        onChange={(e) => updateOption(qi, oi, e.target.value)}
                      />
                      <button
                        className={`absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-xs transition-all ${
                          q.correctIndex === oi
                            ? 'bg-green-500 text-white'
                            : 'bg-white/10 text-white/30 hover:bg-white/20'
                        }`}
                        onClick={() => updateQuestion(qi, 'correctIndex', oi)}
                        title="Mark as correct answer"
                        type="button"
                      >
                        ✓
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <button
            className="btn-ghost w-full mt-6"
            onClick={addQuestion}
          >
            + Add Question
          </button>
        </div>
      </main>
    )
  }

  // Lobby
  if (phase === 'lobby') {
    return (
      <main className="w-screen h-screen bg-black flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="glass-card p-6 sm:p-10 max-w-lg w-full animate-scale-in">
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-green-500/10 border border-green-500/20 mb-4">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              <span className="text-green-400 text-sm font-medium">Quiz is Live!</span>
            </div>
            <h2 className="text-2xl font-bold mb-2">Waiting Room</h2>
            <p className="text-white/40 text-sm">
              {totalQuestions} questions ready · Share the link to join
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 mb-8">
            <div className="glass-card px-6 py-4 text-center">
              <div className="text-4xl font-bold">{participantCount}</div>
              <div className="text-white/40 text-xs mt-1">Players Joined</div>
            </div>
          </div>

          {participants.length > 0 && (
            <div className="mb-8">
              <h3 className="text-sm text-white/30 uppercase tracking-wider mb-3">Players</h3>
              <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                {participants.map((p) => (
                  <span key={p.id} className="participant-pill">{p.name}</span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <button
              className="btn-primary w-full text-lg"
              onClick={startGame}
              disabled={participantCount === 0}
            >
              {participantCount === 0 ? 'Waiting for players...' : `Start Game (${participantCount} players)`}
            </button>
            <button
              className="btn-ghost w-full text-red-400 border-red-400/30 hover:bg-red-400/10"
              onClick={resetGame}
            >
              Cancel Quiz
            </button>
          </div>
        </div>
      </main>
    )
  }

  // Question view (Host)
  if (phase === 'question') {
    const timerPercent = (timeLeft / (questionDurationRef.current / 1000)) * 100

    return (
      <main className="w-screen h-screen bg-black flex flex-col p-3 sm:p-6 md:p-10">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <span className="text-white/40 text-sm sm:text-lg">
            Q{questionIndex + 1}/{totalQuestions}
          </span>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="glass-card px-2 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm">
              {answeredCount}/{participantCount} answered
            </span>
            <span className={`text-2xl sm:text-3xl font-bold font-mono ${timeLeft <= 3 ? 'text-red-400' : 'text-white'}`}>
              {Math.ceil(timeLeft)}
            </span>
          </div>
        </div>

        {/* Timer bar */}
        <div className="timer-bar-container mb-8">
          <div className="timer-bar" style={{ width: `${timerPercent}%` }} />
        </div>

        {/* Question */}
        <div className="flex-1 flex flex-col items-center justify-center max-w-3xl mx-auto w-full">
          <h2 className="text-xl sm:text-3xl md:text-5xl font-bold text-center mb-6 sm:mb-12 animate-scale-in">
            {currentQuestion?.text}
          </h2>

          {/* Answer grid (display only for host) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4 w-full">
            {currentQuestion?.options.map((option, i) => (
              <div
                key={i}
                className={`answer-btn ${answerColors[i]} cursor-default`}
              >
                <span className="mr-3 text-xl opacity-70">{answerIcons[i]}</span>
                {option}
              </div>
            ))}
          </div>
        </div>
      </main>
    )
  }

  // Leaderboard (Host)
  if (phase === 'leaderboard' || phase === 'finished') {
    return (
      <main className="w-screen h-screen bg-black flex flex-col items-center p-4 sm:p-6 md:p-10 overflow-y-auto">
        <div className="max-w-2xl w-full">
          <div className="text-center mb-8 animate-scale-in">
            <h1 className="text-3xl md:text-4xl font-bold mb-2">
              {phase === 'finished' ? '🏆 Final Results' : 'Leaderboard'}
            </h1>
            {phase === 'leaderboard' && (
              <p className="text-white/40 text-sm">
                After Question {questionIndex + 1} of {totalQuestions}
              </p>
            )}
          </div>

          {/* Correct answer reveal */}
          {correctAnswer !== null && currentQuestion && phase === 'leaderboard' && (
            <div className="glass-card p-5 mb-8 text-center animate-scale-in">
              <p className="text-white/40 text-xs uppercase tracking-wider mb-2">Correct Answer</p>
              <p className="text-xl font-semibold text-green-400">
                {answerIcons[correctAnswer]} {currentQuestion.options[correctAnswer]}
              </p>
            </div>
          )}

          {/* Leaderboard */}
          <div className="flex flex-col gap-3 mb-8">
            {leaderboard.map((entry, i) => (
              <div
                key={entry.id}
                className="leaderboard-row"
                style={{ animationDelay: `${i * 0.1}s` }}
              >
                <span className="text-2xl font-bold w-12 text-center">
                  {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}`}
                </span>
                <span className="flex-1 font-medium text-lg truncate">
                  {entry.name}
                </span>
                <div className="text-right">
                  <span className="font-bold font-mono text-xl">{entry.score} pts</span>
                  {entry.lastAnswer && phase === 'leaderboard' && (
                    <div className="text-xs mt-0.5 whitespace-nowrap">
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

          {/* Controls */}
          <div className="flex gap-4 justify-center">
            {phase === 'leaderboard' && (
              <button className="btn-primary text-lg px-10" onClick={nextQuestion}>
                {questionIndex + 1 >= totalQuestions ? 'Show Final Results' : 'Next Question →'}
              </button>
            )}
            {phase === 'finished' && (
              <button className="btn-ghost" onClick={resetGame}>
                Create New Quiz
              </button>
            )}
          </div>
        </div>
      </main>
    )
  }

  return null
}
