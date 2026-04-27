import { useReducer, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  interviewApi,
  sandboxApi,
  TranscriptMessage,
  InterviewSession,
  InterviewFeedback,
  RealtimeTokenResponse,
  CodingProblem,
  RunCodeResponse,
} from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { isProUser, ProLockedView } from '@/src/components/ProGate'
import { Button } from '@/src/components/ui/button'
import {
  Mic, MicOff, PhoneOff, Loader2,
  ArrowLeft, Download, CheckCircle, Code2,
  Play, RotateCcw, Send,
} from 'lucide-react'
import { cn } from '@/src/lib/utils'

const MonacoEditor = lazy(() => import('@monaco-editor/react'))

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'interviewer_speaking' | 'user_speaking' | 'error'

interface LiveCodingState {
  active: boolean
  problemId: string
  callId: string
  problem: CodingProblem | null
  code: string
  runResult: RunCodeResponse | null
  running: boolean
  shownAt: number  // timestamp when problem was shown to candidate
}

interface SessionState {
  voiceStatus: VoiceStatus
  messages: TranscriptMessage[]
  questionsCount: number
  startTime: number | null
  elapsed: number
  completedSession: InterviewSession | null
  ephemeralToken: string
  realtimeModel: string
  liveCoding: LiveCodingState | null
}

type SessionAction =
  | { type: 'SET_STATUS'; status: VoiceStatus }
  | { type: 'ADD_MESSAGE'; msg: TranscriptMessage }
  | { type: 'SET_TOKEN'; token: RealtimeTokenResponse }
  | { type: 'SET_START_TIME'; time: number }
  | { type: 'TICK'; elapsed: number }
  | { type: 'SET_COMPLETED'; session: InterviewSession }
  | { type: 'START_LIVE_CODING'; problemId: string; callId: string }
  | { type: 'SET_LIVE_PROBLEM'; problem: CodingProblem }
  | { type: 'UPDATE_CODE'; code: string }
  | { type: 'SET_RUN_RESULT'; result: RunCodeResponse; running: false }
  | { type: 'SET_RUNNING'; running: boolean }
  | { type: 'END_LIVE_CODING' }

const initialState: SessionState = {
  voiceStatus: 'idle',
  messages: [],
  questionsCount: 0,
  startTime: null,
  elapsed: 0,
  completedSession: null,
  ephemeralToken: '',
  realtimeModel: '',
  liveCoding: null,
}

function reducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'SET_STATUS':
      return { ...state, voiceStatus: action.status }
    case 'ADD_MESSAGE': {
      const isInterviewer = action.msg.role === 'interviewer'
      return {
        ...state,
        messages: [...state.messages, action.msg],
        questionsCount: isInterviewer ? state.questionsCount + 1 : state.questionsCount,
      }
    }
    case 'SET_TOKEN':
      return { ...state, ephemeralToken: action.token.ephemeral_token, realtimeModel: action.token.model }
    case 'SET_START_TIME':
      return { ...state, startTime: action.time }
    case 'TICK':
      return { ...state, elapsed: action.elapsed }
    case 'SET_COMPLETED':
      return { ...state, completedSession: action.session }
    case 'START_LIVE_CODING':
      return {
        ...state,
        liveCoding: {
          active: true, problemId: action.problemId, callId: action.callId,
          problem: null, code: '', runResult: null, running: false,
          shownAt: Date.now(),
        },
      }
    case 'SET_LIVE_PROBLEM':
      if (!state.liveCoding) return state
      return {
        ...state,
        liveCoding: { ...state.liveCoding, problem: action.problem, code: action.problem.starter_code },
      }
    case 'UPDATE_CODE':
      if (!state.liveCoding) return state
      return { ...state, liveCoding: { ...state.liveCoding, code: action.code } }
    case 'SET_RUN_RESULT':
      if (!state.liveCoding) return state
      return { ...state, liveCoding: { ...state.liveCoding, runResult: action.result, running: false } }
    case 'SET_RUNNING':
      if (!state.liveCoding) return state
      return { ...state, liveCoding: { ...state.liveCoding, running: action.running } }
    case 'END_LIVE_CODING':
      return { ...state, liveCoding: null }
    default:
      return state
  }
}

// ---------------------------------------------------------------------------
// WebRTC Realtime API hook
// ---------------------------------------------------------------------------

interface FunctionCall {
  name: string
  callId: string
  args: Record<string, unknown>
}

interface UseRealtimeOptions {
  ephemeralToken: string
  model: string
  onMessage: (msg: TranscriptMessage) => void
  onStatusChange: (s: VoiceStatus) => void
  onMuteChange: (muted: boolean) => void
  onFunctionCall: (call: FunctionCall) => void
}

function useRealtimeAPI({
  ephemeralToken, model, onMessage, onStatusChange, onMuteChange, onFunctionCall,
}: UseRealtimeOptions) {
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const mutedRef = useRef(false)
  const sessionReadyFiredRef = useRef(false)

  const handleSessionReady = useCallback(() => {
    if (sessionReadyFiredRef.current) return
    sessionReadyFiredRef.current = true
    const dc = dcRef.current
    if (dc?.readyState === 'open') {
      dc.send(JSON.stringify({ type: 'response.create' }))
    }
  }, [])

  const connect = useCallback(async () => {
    onStatusChange('connecting')
    try {
      const pc = new RTCPeerConnection()
      pcRef.current = pc
      const audio = new Audio()
      audio.autoplay = true
      audioRef.current = audio
      pc.ontrack = (e) => { audio.srcObject = e.streams[0] }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      stream.getTracks().forEach(t => pc.addTrack(t, stream))
      const dc = pc.createDataChannel('oai-events')
      dcRef.current = dc
      dc.onopen = () => onStatusChange('connected')
      dc.onmessage = (e) => handleServerEvent(
        JSON.parse(e.data), onMessage, onStatusChange, onFunctionCall, handleSessionReady,
      )
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      const resp = await fetch(`https://api.openai.com/v1/realtime?model=${model}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${ephemeralToken}`, 'Content-Type': 'application/sdp' },
        body: offer.sdp,
      })
      if (!resp.ok) throw new Error('Failed to connect to Realtime API')
      const sdp = await resp.text()
      await pc.setRemoteDescription({ type: 'answer', sdp })
    } catch (err) {
      console.error('Realtime connect error:', err)
      onStatusChange('error')
    }
  }, [ephemeralToken, model, onMessage, onStatusChange, onFunctionCall])

  const disconnect = useCallback(() => {
    sessionReadyFiredRef.current = false
    dcRef.current?.close()
    pcRef.current?.close()
    streamRef.current?.getTracks().forEach(t => t.stop())
    if (audioRef.current) audioRef.current.srcObject = null
    pcRef.current = null
    dcRef.current = null
    streamRef.current = null
  }, [])

  const toggleMute = useCallback(() => {
    if (!streamRef.current) return
    mutedRef.current = !mutedRef.current
    streamRef.current.getAudioTracks().forEach(t => { t.enabled = !mutedRef.current })
    onMuteChange(mutedRef.current)
  }, [onMuteChange])

  const sendFunctionResult = useCallback((callId: string, output: string) => {
    const dc = dcRef.current
    if (!dc || dc.readyState !== 'open') return
    dc.send(JSON.stringify({
      type: 'conversation.item.create',
      item: { type: 'function_call_output', call_id: callId, output },
    }))
    dc.send(JSON.stringify({ type: 'response.create' }))
  }, [])

  const sendTextMessage = useCallback((text: string) => {
    const dc = dcRef.current
    if (!dc || dc.readyState !== 'open') return
    dc.send(JSON.stringify({
      type: 'conversation.item.create',
      item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
    }))
    dc.send(JSON.stringify({ type: 'response.create' }))
  }, [])

  return { connect, disconnect, toggleMute, sendFunctionResult, sendTextMessage }
}

function handleServerEvent(
  event: Record<string, unknown>,
  onMessage: (msg: TranscriptMessage) => void,
  onStatusChange: (s: VoiceStatus) => void,
  onFunctionCall: (call: FunctionCall) => void,
  onSessionReady: () => void,
) {
  const type = event.type as string
  if (type === 'session.created' || type === 'session.updated') {
    onSessionReady()
    return
  }
  if (type === 'conversation.item.input_audio_transcription.completed') {
    const transcript = (event.transcript as string) || ''
    if (transcript.trim()) onMessage({ role: 'candidate', content: transcript, timestamp: new Date().toISOString() })
    onStatusChange('connected')
  } else if (type === 'response.audio_transcript.done') {
    const transcript = (event.transcript as string) || ''
    if (transcript.trim()) onMessage({ role: 'interviewer', content: transcript, timestamp: new Date().toISOString() })
    onStatusChange('connected')
  } else if (type === 'input_audio_buffer.speech_started') {
    onStatusChange('user_speaking')
  } else if (type === 'response.audio.delta') {
    onStatusChange('interviewer_speaking')
  } else if (type === 'response.output_item.done') {
    const item = event.item as Record<string, unknown> | undefined
    if (item?.type === 'function_call' && item?.name === 'start_live_coding') {
      const rawArgs = (item.arguments as string) || '{}'
      try {
        const args = JSON.parse(rawArgs) as Record<string, unknown>
        onFunctionCall({ name: 'start_live_coding', callId: item.call_id as string, args })
      } catch {
        // malformed args — ignore
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Dot matrix orb visualizer
// ---------------------------------------------------------------------------

const COLS = 14
const ROWS = 8

function DotMatrix({ status }: { status: VoiceStatus }) {
  const isSpeaking = status === 'interviewer_speaking' || status === 'user_speaking'
  const isUser = status === 'user_speaking'

  return (
    <div
      className="grid gap-[5px]"
      style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}
      aria-hidden="true"
    >
      {Array.from({ length: ROWS * COLS }).map((_, idx) => {
        const col = idx % COLS
        const row = Math.floor(idx / COLS)
        const cx = col / (COLS - 1)
        const cy = row / (ROWS - 1)
        const dist = Math.sqrt((cx - 0.5) ** 2 + (cy - 0.5) ** 2)
        const inOrb = dist < 0.42
        const rimZone = dist >= 0.32 && dist < 0.42

        let base = inOrb ? 0.15 : 0.05
        if (isSpeaking && inOrb) base = rimZone ? 0.9 : 0.4 + Math.random() * 0.5
        if (!isSpeaking && inOrb && dist < 0.2) base = 0.25

        const colour = isUser ? '#22c55e' : '#06b6d4'
        const delay = `${((col * 0.06 + row * 0.12) % 0.8).toFixed(2)}s`
        const dur = `${(0.5 + ((col + row) % 4) * 0.15).toFixed(2)}s`

        return (
          <div
            key={`dot-${idx}`}
            className={cn('rounded-full transition-all', isSpeaking && inOrb && 'animate-pulse')}
            style={{ width: 5, height: 5, backgroundColor: colour, opacity: base, animationDelay: delay, animationDuration: dur }}
          />
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Status chip
// ---------------------------------------------------------------------------

function StatusChip({ status, language }: { status: VoiceStatus; language: string }) {
  const labels: Record<VoiceStatus, { ru: string; en: string; dot: string }> = {
    idle:                 { ru: 'Готов',              en: 'Ready',               dot: 'bg-zinc-500' },
    connecting:           { ru: 'Подключение…',        en: 'Connecting…',         dot: 'bg-yellow-400 animate-pulse' },
    connected:            { ru: 'Слушает',             en: 'Listening',           dot: 'bg-cyan-400' },
    interviewer_speaking: { ru: 'Интервьюер говорит', en: 'Interviewer speaking', dot: 'bg-cyan-400 animate-pulse' },
    user_speaking:        { ru: 'Вы говорите',         en: 'You are speaking',    dot: 'bg-green-400 animate-pulse' },
    error:                { ru: 'Ошибка',              en: 'Error',               dot: 'bg-red-500' },
  }
  const cfg = labels[status]
  return (
    <div className="flex items-center gap-2">
      <div className={cn('w-2 h-2 rounded-full', cfg.dot)} />
      <span className="text-xs font-mono tracking-widest text-muted-foreground uppercase">
        {language === 'ru' ? cfg.ru : cfg.en}
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Transcription panel
// ---------------------------------------------------------------------------

function TranscriptPanel({ messages, language }: { messages: TranscriptMessage[]; language: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [messages])

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <p className="text-[10px] font-mono tracking-[0.2em] text-muted-foreground mb-3 shrink-0">
        {language === 'ru' ? 'ТРАНСКРИПЦИЯ' : 'TRANSCRIPT'}
      </p>
      <div ref={ref} className="flex-1 overflow-y-auto space-y-3 pr-1">
        {messages.length === 0 && <p className="text-xs text-muted-foreground/40 font-mono">—</p>}
        {messages.map((msg) => {
          const isAgent = msg.role === 'interviewer'
          const key = `${msg.role}-${msg.timestamp ?? ''}-${msg.content.slice(0, 20)}`
          return (
            <div key={key} className="space-y-0.5">
              <p className={cn('text-[10px] font-mono tracking-widest uppercase',
                isAgent ? 'text-cyan-500' : 'text-green-500')}>
                {isAgent ? (language === 'ru' ? 'АГЕНТ' : 'AGENT') : (language === 'ru' ? 'ВЫ' : 'YOU')}
              </p>
              <p className={cn('text-sm leading-relaxed', isAgent ? 'text-foreground' : 'text-muted-foreground')}>
                {msg.content}
              </p>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Live coding panel
// ---------------------------------------------------------------------------

function TestResultsBadge({ result }: { result: RunCodeResponse }) {
  if (result.status === 'error') {
    return <span className="text-xs font-mono text-red-400">{result.error?.slice(0, 60)}</span>
  }
  const colour = result.status === 'passed' ? 'text-green-400' : 'text-red-400'
  return (
    <span className={cn('text-xs font-mono', colour)}>
      {result.passed}/{result.total} tests passed
    </span>
  )
}

interface LiveCodingPanelProps {
  lc: LiveCodingState
  language: string
  editorTheme: 'light' | 'dark'
  onUpdateCode: (code: string) => void
  onRun: () => void
  onSubmit: () => void
  onReset: () => void
  onClose: () => void
}

function LiveCodingPanel({ lc, language, editorTheme, onUpdateCode, onRun, onSubmit, onReset, onClose }: LiveCodingPanelProps) {
  const { problem, code, runResult, running } = lc
  const isRu = language === 'ru'

  if (!problem) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-cyan-400" />
      </div>
    )
  }

  const description = isRu ? (problem.description_ru || problem.description_en) : problem.description_en

  const monacoTheme = editorTheme === 'dark' ? 'vs-dark' : 'light'

  return (
    <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
      {/* Left: problem statement */}
      <div className="lg:w-96 xl:w-[420px] border-r border-border overflow-y-auto p-5 space-y-4 shrink-0 bg-background">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-mono text-muted-foreground tracking-widest uppercase">
              {isRu ? 'ЗАДАЧА' : 'PROBLEM'}
            </p>
            <h2 className="text-base font-bold text-foreground mt-0.5">{problem.title}</h2>
          </div>
          <span className={cn('text-xs font-mono px-2 py-0.5 rounded',
            problem.difficulty === 'Easy' ? 'bg-green-500/10 text-green-500' :
            problem.difficulty === 'Medium' ? 'bg-yellow-500/10 text-yellow-500' :
            'bg-red-500/10 text-red-500')}>
            {problem.difficulty}
          </span>
        </div>

        <p className="text-sm text-foreground/80 leading-relaxed">{description}</p>

        {problem.examples.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-mono text-muted-foreground tracking-widest uppercase">
              {isRu ? 'ПРИМЕРЫ' : 'EXAMPLES'}
            </p>
            {problem.examples.map((ex) => (
              <div key={ex.input} className="bg-muted rounded p-3 text-xs font-mono space-y-1">
                <p className="text-foreground/70"><span className="text-muted-foreground">Input: </span>{ex.input}</p>
                <p className="text-foreground/70"><span className="text-muted-foreground">Output: </span>{ex.output}</p>
                {ex.explanation && <p className="text-muted-foreground">{ex.explanation}</p>}
              </div>
            ))}
          </div>
        )}

        {problem.constraints_en.length > 0 && (
          <div className="space-y-1">
            <p className="text-[10px] font-mono text-muted-foreground tracking-widest uppercase">
              {isRu ? 'ОГРАНИЧЕНИЯ' : 'CONSTRAINTS'}
            </p>
            <ul className="space-y-0.5">
              {problem.constraints_en.map(c => (
                <li key={c} className="text-xs text-muted-foreground font-mono">• {c}</li>
              ))}
            </ul>
          </div>
        )}

        <button
          onClick={onClose}
          className="text-xs text-muted-foreground hover:text-foreground font-mono transition-colors"
        >
          {isRu ? '← Вернуться к голосу' : '← Back to voice'}
        </button>
      </div>

      {/* Right: editor + console */}
      <div className="flex-1 flex flex-col min-h-0">
        {/* Editor toolbar */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-muted/50">
          <div className="flex items-center gap-2">
            <Code2 className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-xs font-mono text-muted-foreground">Python 3</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onReset}
              className="flex items-center gap-1 text-xs font-mono text-muted-foreground hover:text-foreground transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              {isRu ? 'Сброс' : 'Reset'}
            </button>
            <button
              onClick={onRun}
              disabled={running || !problem.sandbox}
              className="flex items-center gap-1.5 px-3 py-1 rounded bg-cyan-600/20 hover:bg-cyan-600/30 disabled:opacity-40 text-cyan-600 dark:text-cyan-400 text-xs font-mono transition-colors"
            >
              {running ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
              {isRu ? 'Запустить' : 'Run'}
            </button>
            <button
              onClick={onSubmit}
              className="flex items-center gap-1.5 px-3 py-1 rounded bg-green-600/20 hover:bg-green-600/30 text-green-600 dark:text-green-400 text-xs font-mono transition-colors"
            >
              <Send className="w-3 h-3" />
              {isRu ? 'Отправить AI' : 'Submit to AI'}
            </button>
          </div>
        </div>

        {/* Monaco editor */}
        <div className="flex-1 min-h-0">
          <Suspense fallback={<div className="flex-1 bg-muted" />}>
            <MonacoEditor
              height="100%"
              language="python"
              theme={monacoTheme}
              value={code}
              onChange={(val) => onUpdateCode(val ?? '')}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 4,
                fontFamily: 'JetBrains Mono, Menlo, monospace',
              }}
            />
          </Suspense>
        </div>

        {/* Console output */}
        <div className="border-t border-border bg-muted/50 px-4 py-2 min-h-[60px] max-h-40 overflow-y-auto">
          <p className="text-[10px] font-mono text-muted-foreground mb-1 tracking-widest">
            {isRu ? 'ВЫВОД' : 'OUTPUT'}
          </p>
          {!runResult && !running && (
            <p className="text-xs text-muted-foreground/60 font-mono">
              {problem.sandbox
                ? (isRu ? 'Нажмите «Запустить» для выполнения тестов' : 'Press Run to execute tests')
                : (isRu ? 'Автотестирование недоступно — отправьте код AI' : 'Auto-testing unavailable — submit to AI')}
            </p>
          )}
          {running && <p className="text-xs text-cyan-500 font-mono animate-pulse">{isRu ? 'Выполнение...' : 'Running...'}</p>}
          {runResult && !running && (
            <div className="space-y-1">
              <TestResultsBadge result={runResult} />
              {runResult.test_results?.map((tr) => (
                <div key={`tr-${tr.index}`} className="flex items-center gap-2 text-xs font-mono">
                  <span className={tr.passed ? 'text-green-500' : 'text-red-500'}>
                    {tr.passed ? '✓' : '✗'}
                  </span>
                  <span className="text-muted-foreground">
                    {tr.error
                      ? `Error: ${tr.error}`
                      : `got ${JSON.stringify(tr.result)} · ${tr.elapsed_ms}ms`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Skill bar + FeedbackPanel
// ---------------------------------------------------------------------------

function SkillBar({ name, score }: { name: string; score: number }) {
  const colour = score >= 7 ? '#22c55e' : score >= 5 ? '#eab308' : '#ef4444'
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <span className="text-foreground/80">{name}</span>
        <span className="font-bold" style={{ color: colour }}>{score.toFixed(1)}</span>
      </div>
      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${score * 10}%`, backgroundColor: colour }} />
      </div>
    </div>
  )
}

function FeedbackPanel({ feedback, language, onDownload, onBack }: {
  feedback: InterviewFeedback
  language: string
  onDownload: () => void
  onBack: () => void
}) {
  const t = language === 'ru'
    ? { back: 'К списку', download: 'Скачать PDF', strengths: 'Сильные стороны', weaknesses: 'Зоны роста', recs: 'Рекомендации', skills: 'Оценка навыков' }
    : { back: 'Back', download: 'Download PDF', strengths: 'Strengths', weaknesses: 'Areas to improve', recs: 'Recommendations', skills: 'Skill Breakdown' }
  const scoreColour = feedback.overall_score >= 7 ? '#22c55e' : feedback.overall_score >= 5 ? '#eab308' : '#ef4444'

  return (
    <div className="min-h-screen bg-background text-foreground py-10">
      <div className="max-w-2xl mx-auto px-4 space-y-6">
        <div className="rounded-2xl border border-border bg-muted/40 p-6 text-center space-y-2">
          <CheckCircle className="w-10 h-10 mx-auto text-green-500" />
          <p className="text-muted-foreground text-sm font-mono tracking-widest uppercase">
            {language === 'ru' ? 'Интервью завершено' : 'Interview completed'}
          </p>
          <div className="flex items-center justify-center gap-4 mt-2">
            <span className="text-5xl font-black" style={{ color: scoreColour }}>{feedback.overall_score.toFixed(1)}</span>
            <div className="text-left">
              <div className="text-xl font-bold">{feedback.overall_level}</div>
              <div className="text-muted-foreground text-sm">/10</div>
            </div>
          </div>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">{feedback.summary}</p>
        </div>

        {feedback.skill_scores.length > 0 && (
          <div className="rounded-2xl border border-border bg-muted/40 p-5 space-y-3">
            <h3 className="font-mono text-[10px] tracking-[0.2em] text-muted-foreground uppercase">{t.skills}</h3>
            {feedback.skill_scores.map(s => <SkillBar key={s.name} name={s.name} score={s.score} />)}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-border bg-muted/40 p-5 space-y-2">
            <h3 className="font-mono text-[10px] tracking-[0.2em] text-green-500 uppercase">{t.strengths}</h3>
            <ul className="space-y-1.5">
              {feedback.strengths.map(s => (
                <li key={s} className="flex gap-2 text-sm text-foreground/80"><span className="text-green-500 mt-0.5">✓</span>{s}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-border bg-muted/40 p-5 space-y-2">
            <h3 className="font-mono text-[10px] tracking-[0.2em] text-red-500 uppercase">{t.weaknesses}</h3>
            <ul className="space-y-1.5">
              {feedback.weaknesses.map(w => (
                <li key={w} className="flex gap-2 text-sm text-foreground/80"><span className="text-red-500 mt-0.5">✗</span>{w}</li>
              ))}
            </ul>
          </div>
        </div>

        {feedback.recommendations.length > 0 && (
          <div className="rounded-2xl border border-border bg-muted/40 p-5 space-y-2">
            <h3 className="font-mono text-[10px] tracking-[0.2em] text-cyan-500 uppercase">{t.recs}</h3>
            <ol className="space-y-2">
              {feedback.recommendations.map((r, idx) => (
                <li key={r} className="flex gap-3 text-sm text-foreground/80">
                  <span className="w-5 h-5 rounded bg-cyan-500/10 text-cyan-500 text-xs flex items-center justify-center shrink-0 mt-0.5 font-bold">
                    {idx + 1}
                  </span>
                  {r}
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="flex gap-3">
          <Button variant="outline" onClick={onBack} className="flex-1 gap-2 border-zinc-700 text-zinc-300 hover:bg-zinc-800">
            <ArrowLeft className="w-4 h-4" />{t.back}
          </Button>
          <Button onClick={onDownload} className="flex-1 gap-2 bg-cyan-600 hover:bg-cyan-500 text-white">
            <Download className="w-4 h-4" />{t.download}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Muted state
// ---------------------------------------------------------------------------

function useMutedState() {
  const [muted, setMuted] = useReducer((_prev: boolean, next: boolean) => next, false)
  return { muted, setMuted }
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function InterviewSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const navigate = useNavigate()
  const { language, theme, user } = useAppStore()
  const [state, dispatch] = useReducer(reducer, initialState)
  const { muted, setMuted } = useMutedState()

  const qc = useQueryClient()
  const { data: sessionData, isLoading: sessionLoading } = useQuery({
    queryKey: ['interview-session', sessionId],
    queryFn: () => interviewApi.getSession(sessionId!),
    enabled: !!sessionId,
  })

  const tokenMutation = useMutation({
    mutationFn: () => interviewApi.getRealtimeToken(sessionId!),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['interview-session', sessionId] })
      dispatch({ type: 'SET_TOKEN', token: data })
    },
  })

  const completeMutation = useMutation({
    mutationFn: (durationSec: number) =>
      interviewApi.completeSession(sessionId!, state.messages, state.questionsCount, durationSec),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['interview-session', sessionId] })
      dispatch({ type: 'SET_COMPLETED', session: data })
    },
  })

  const addMessage = useCallback((msg: TranscriptMessage) => {
    dispatch({ type: 'ADD_MESSAGE', msg })
  }, [])

  const setStatus = useCallback((s: VoiceStatus) => {
    dispatch({ type: 'SET_STATUS', status: s })
  }, [])

  const handleFunctionCall = useCallback((call: FunctionCall) => {
    if (call.name === 'start_live_coding') {
      const problemId = call.args.problem_id as string
      dispatch({ type: 'START_LIVE_CODING', problemId, callId: call.callId })
    }
  }, [])

  const { connect, disconnect, toggleMute, sendFunctionResult, sendTextMessage } = useRealtimeAPI({
    ephemeralToken: state.ephemeralToken,
    model: state.realtimeModel,
    onMessage: addMessage,
    onStatusChange: setStatus,
    onMuteChange: setMuted,
    onFunctionCall: handleFunctionCall,
  })

  // Load problem when live coding starts
  useEffect(() => {
    const lc = state.liveCoding
    if (!lc?.active || lc.problem || !lc.problemId) return
    sandboxApi.getProblem(lc.problemId).then(problem => {
      dispatch({ type: 'SET_LIVE_PROBLEM', problem })
      sendFunctionResult(lc.callId, JSON.stringify({
        status: 'ok',
        problem: problem.title,
        message: 'Live coding session started. Problem presented to candidate.',
      }))
    }).catch(() => {
      dispatch({ type: 'END_LIVE_CODING' })
    })
  }, [state.liveCoding, sendFunctionResult])

  useEffect(() => {
    if (state.ephemeralToken && state.realtimeModel && state.voiceStatus === 'idle') {
      dispatch({ type: 'SET_START_TIME', time: Date.now() })
      connect()
    }
  }, [state.ephemeralToken, state.realtimeModel, state.voiceStatus, connect])

  useEffect(() => {
    const isActive = ['connected', 'user_speaking', 'interviewer_speaking'].includes(state.voiceStatus)
    if (!isActive) return
    const interval = setInterval(() => {
      if (state.startTime) dispatch({ type: 'TICK', elapsed: Math.floor((Date.now() - state.startTime) / 1000) })
    }, 1000)
    return () => clearInterval(interval)
  }, [state.voiceStatus, state.startTime])

  useEffect(() => {
    if (!sessionId || state.messages.length === 0) return
    const timer = setTimeout(() => {
      interviewApi.saveTranscript(sessionId, state.messages, state.questionsCount).catch(() => {})
    }, 5000)
    return () => clearTimeout(timer)
  }, [state.messages, sessionId, state.questionsCount])

  const handleEnd = () => {
    disconnect()
    const durationSec = state.startTime ? Math.floor((Date.now() - state.startTime) / 1000) : 0
    completeMutation.mutate(durationSec)
  }

  const handleRunCode = async () => {
    if (!state.liveCoding) return
    dispatch({ type: 'SET_RUNNING', running: true })
    try {
      const result = await sandboxApi.runCode(state.liveCoding.problemId, state.liveCoding.code)
      dispatch({ type: 'SET_RUN_RESULT', result, running: false })
    } catch {
      dispatch({ type: 'SET_RUNNING', running: false })
    }
  }

  const handleSubmitToAI = () => {
    if (!state.liveCoding) return
    const { problem, code, runResult, shownAt } = state.liveCoding
    const elapsedSeconds = Math.round((Date.now() - shownAt) / 1000)
    const codeLength = code.length
    const minTypingSeconds = Math.round(codeLength / 8)
    const lines = code.split('\n').filter(l => l.trim().length > 0)
    const commentedLines = lines.filter(l => l.trim().startsWith('#') || /\S.*#\s+\w/.test(l))
    const hasAiComments = lines.length > 3 && commentedLines.length / lines.length > 0.4
    const resultSummary = runResult
      ? `Tests: ${runResult.passed}/${runResult.total} passed`
      : 'Not yet run'
    const meta = `[CHEAT_META elapsed_seconds=${elapsedSeconds} code_length=${codeLength} min_typing_seconds=${minTypingSeconds} has_ai_comments=${hasAiComments}]`
    const text = `[Live Coding — ${problem?.title ?? ''}]\n${resultSummary}\n${meta}\n\nMy solution:\n\`\`\`python\n${code}\n\`\`\``
    sendTextMessage(text)
  }

  const formatTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  if (sessionLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-cyan-500" />
      </div>
    )
  }

  if (sessionData?.status === 'completed' && sessionData.feedback && !state.completedSession) {
    return (
      <FeedbackPanel
        feedback={sessionData.feedback}
        language={language}
        onDownload={() => interviewApi.downloadReport(sessionData.id)}
        onBack={() => navigate('/interview')}
      />
    )
  }

  if (state.completedSession?.feedback) {
    return (
      <FeedbackPanel
        feedback={state.completedSession.feedback}
        language={language}
        onDownload={() => interviewApi.downloadReport(state.completedSession!.id)}
        onBack={() => navigate('/interview')}
      />
    )
  }

  if (completeMutation.isPending) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 text-muted-foreground">
        <Loader2 className="w-10 h-10 animate-spin text-cyan-500" />
        <p className="font-mono text-sm tracking-widest uppercase">
          {language === 'ru' ? 'Генерация фидбека…' : 'Generating feedback…'}
        </p>
      </div>
    )
  }

  const isActive = ['connected', 'user_speaking', 'interviewer_speaking'].includes(state.voiceStatus)

  if (!isProUser(user)) return <ProLockedView />

  return (
    <div className="-m-4 md:-m-6 -mb-20 md:-mb-20 lg:-mb-4 h-full flex flex-col overflow-hidden bg-background text-foreground">
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-border shrink-0">
        <button
          onClick={() => { disconnect(); navigate('/interview') }}
          className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          {language === 'ru' ? 'Назад' : 'Back'}
        </button>
        <div className="flex items-center gap-4 text-xs font-mono text-muted-foreground">
          {state.liveCoding?.active && (
            <div className="flex items-center gap-1.5 text-cyan-500">
              <Code2 className="w-3.5 h-3.5" />
              <span className="tracking-widest uppercase text-[10px]">Live Coding</span>
            </div>
          )}
          {isActive && (
            <>
              <span>{state.questionsCount} {language === 'ru' ? 'вопр.' : 'q'}</span>
              <span className="text-foreground font-bold tracking-widest">{formatTime(state.elapsed)}</span>
            </>
          )}
          {isActive && (
            <button
              onClick={handleEnd}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-500 text-xs font-mono transition-colors"
            >
              <PhoneOff className="w-3 h-3" />
              {language === 'ru' ? 'Завершить' : 'End'}
            </button>
          )}
        </div>
      </div>

      {/* Live coding mode */}
      {state.liveCoding?.active && (
        <LiveCodingPanel
          lc={state.liveCoding}
          language={language}
          editorTheme={theme}
          onUpdateCode={(code) => dispatch({ type: 'UPDATE_CODE', code })}
          onRun={handleRunCode}
          onSubmit={handleSubmitToAI}
          onReset={() => {
            if (state.liveCoding?.problem) {
              dispatch({ type: 'UPDATE_CODE', code: state.liveCoding.problem.starter_code })
            }
          }}
          onClose={() => dispatch({ type: 'END_LIVE_CODING' })}
        />
      )}

      {/* Voice mode */}
      {!state.liveCoding?.active && (
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* Left: visualizer */}
          <div className="flex-1 flex flex-col items-center justify-center gap-8 p-8">
            <p className="text-xs font-mono tracking-[0.25em] text-muted-foreground/60 uppercase">
              {language === 'ru' ? 'ИИ-Интервьюер' : 'AI Interviewer'}
            </p>

            <DotMatrix status={state.voiceStatus} />

            <StatusChip status={state.voiceStatus} language={language} />

            {state.voiceStatus === 'idle' && !state.ephemeralToken && (
              <button
                onClick={() => tokenMutation.mutate()}
                disabled={tokenMutation.isPending}
                className="mt-2 px-8 py-3 rounded-full bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-mono text-sm tracking-widest uppercase transition-colors flex items-center gap-2"
              >
                {tokenMutation.isPending
                  ? <><Loader2 className="w-4 h-4 animate-spin" />{language === 'ru' ? 'Подключение…' : 'Connecting…'}</>
                  : <><Mic className="w-4 h-4" />{language === 'ru' ? 'Начать' : 'Start'}</>
                }
              </button>
            )}

            {isActive && (
              <div className="flex items-center gap-4">
                <button
                  onClick={toggleMute}
                  className={cn(
                    'w-14 h-14 rounded-full flex items-center justify-center transition-all border',
                    muted
                      ? 'bg-red-500/10 border-red-500/30 text-red-500 hover:bg-red-500/20'
                      : 'bg-muted border-border text-muted-foreground hover:text-foreground hover:bg-muted/80',
                  )}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                >
                  {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
              </div>
            )}
          </div>

          {/* Right: transcript — only this scrolls */}
          <div className="lg:w-80 xl:w-96 border-t lg:border-t-0 lg:border-l border-border p-6 flex flex-col overflow-hidden">
            <TranscriptPanel messages={state.messages} language={language} />
          </div>
        </div>
      )}
    </div>
  )
}
