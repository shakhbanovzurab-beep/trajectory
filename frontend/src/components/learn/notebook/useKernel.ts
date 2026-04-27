import { useCallback, useEffect, useRef, useState } from 'react'

export interface KernelState {
  status: 'idle' | 'starting' | 'busy'
  ready: boolean
}

interface StreamCallback {
  (stream: 'stdout' | 'stderr', text: string): void
}

interface KernelRichResult {
  stdout: string
  error: string | null
  images: string[]
  html: string | null
  reprText: string | null
}

interface Pending {
  id: string
  stream: StreamCallback | null
  stdoutChunks: string[]
  resolve: (r: KernelRichResult) => void
}

function _resetWorker(): Worker {
  return new Worker('/pyodide-worker.js')
}

function _finalize(pending: Pending, payload: {
  error?: string | null
  images?: unknown
  html?: string | null
  repr?: string | null
  extra_text?: string
}): KernelRichResult {
  const stdout = pending.stdoutChunks.join('') + (payload.extra_text ?? '')
  const images = Array.isArray(payload.images)
    ? (payload.images as unknown[])
        .filter((x): x is string => typeof x === 'string')
    : []
  return {
    stdout,
    error: typeof payload.error === 'string' ? payload.error : null,
    images,
    html: typeof payload.html === 'string' ? payload.html : null,
    reprText: typeof payload.repr === 'string' ? payload.repr : null,
  }
}

export function useNotebookKernel(packages: string[]): {
  state: KernelState
  canInterrupt: boolean
  run: (code: string, onStream?: StreamCallback) => Promise<KernelRichResult>
  interrupt: () => void
  restart: () => Promise<void>
} {
  const [state, setState] = useState<KernelState>({ status: 'idle', ready: false })
  const workerRef = useRef<Worker | null>(null)
  const pendingRef = useRef<Pending | null>(null)
  const pkgRef = useRef<string[]>(packages)
  useEffect(() => { pkgRef.current = packages }, [packages])
  const interruptBufRef = useRef<Uint8Array | null>(null)

  const attachWorker = useCallback((w: Worker) => {
    w.onmessage = (e: MessageEvent) => {
      const msg = e.data as {
        type: string
        id?: string
        stream?: 'stdout' | 'stderr'
        text?: string
        payload?: {
          error?: string | null
          images?: unknown
          html?: string | null
          repr?: string | null
          extra_text?: string
        }
        error?: string
      }
      if (msg.type === 'stream' && pendingRef.current
        && pendingRef.current.id === msg.id) {
        const text = msg.text ?? ''
        if (msg.stream === 'stdout') pendingRef.current.stdoutChunks.push(text)
        if (msg.stream === 'stderr') pendingRef.current.stdoutChunks.push(text)
        pendingRef.current.stream?.(msg.stream ?? 'stdout', text)
        return
      }
      if (msg.type === 'result' && pendingRef.current
        && pendingRef.current.id === msg.id) {
        const result = _finalize(pendingRef.current, msg.payload ?? {})
        pendingRef.current.resolve(result)
        pendingRef.current = null
        setState((prev) => ({ ...prev, status: 'idle' }))
      }
      if (msg.type === 'error' && pendingRef.current
        && pendingRef.current.id === msg.id) {
        pendingRef.current.stdoutChunks.push('')
        const err = msg.error ?? 'worker error'
        pendingRef.current.resolve({
          stdout: pendingRef.current.stdoutChunks.join(''),
          error: err, images: [], html: null, reprText: null,
        })
        pendingRef.current = null
        setState((prev) => ({ ...prev, status: 'idle' }))
      }
    }
  }, [])

  const initInterruptBuffer = useCallback(
    (w: Worker): void => {
      // SharedArrayBuffer only works when COOP/COEP are set (cross-origin-
      // isolated). Fall back to worker-terminate interrupt otherwise.
      if (typeof SharedArrayBuffer === 'undefined' ||
        typeof (globalThis as { crossOriginIsolated?: boolean })
          .crossOriginIsolated !== 'boolean' ||
        !(globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated) {
        w.postMessage({ cmd: 'init-interrupt', buffer: null })
        return
      }
      const sab = new SharedArrayBuffer(1)
      interruptBufRef.current = new Uint8Array(sab)
      w.postMessage({ cmd: 'init-interrupt', buffer: sab })
    },
    [],
  )

  const ensure = useCallback(async () => {
    if (workerRef.current) return workerRef.current
    setState({ status: 'starting', ready: false })
    const w = _resetWorker()
    workerRef.current = w
    attachWorker(w)
    initInterruptBuffer(w)
    const pkgs = pkgRef.current
    await new Promise<void>((resolve) => {
      const ok = (e: MessageEvent) => {
        if (e.data?.type === 'loaded' && e.data?.id === 'boot') {
          w.removeEventListener('message', ok)
          resolve()
        }
      }
      w.addEventListener('message', ok)
      w.postMessage({ cmd: 'load', id: 'boot', packages: pkgs })
    })
    setState({ status: 'idle', ready: true })
    return w
  }, [attachWorker, initInterruptBuffer])

  const run = useCallback(
    async (code: string, onStream?: StreamCallback): Promise<KernelRichResult> => {
      const w = await ensure()
      const id = `r-${Math.random().toString(36).slice(2, 10)}`
      setState((prev) => ({ ...prev, status: 'busy' }))
      return new Promise<KernelRichResult>((resolve) => {
        pendingRef.current = {
          id, stream: onStream ?? null, stdoutChunks: [], resolve,
        }
        w.postMessage({ cmd: 'run', id, code, packages: pkgRef.current })
      })
    },
    [ensure],
  )

  const interrupt = useCallback(() => {
    const sab = interruptBufRef.current
    if (sab) {
      sab[0] = 2 // SIGINT marker recognised by pyodide.setInterruptBuffer
      return
    }
    // Fallback: terminate + respawn worker. Loses kernel state, but gets us
    // out of a runaway loop. We resolve the pending run with a clear message
    // so the UI reflects the interrupt.
    const w = workerRef.current
    if (!w) return
    w.terminate()
    workerRef.current = null
    if (pendingRef.current) {
      pendingRef.current.resolve({
        stdout: pendingRef.current.stdoutChunks.join(''),
        error: 'Interrupted — kernel restarted',
        images: [], html: null, reprText: null,
      })
      pendingRef.current = null
    }
    setState({ status: 'idle', ready: false })
    // Re-init for next run.
    ensure().catch(() => { /* ignore */ })
  }, [ensure])

  const restart = useCallback(async () => {
    const w = workerRef.current
    if (!w) return
    w.postMessage({ cmd: 'reset', id: 'reset' })
    setState({ status: 'starting', ready: false })
    await new Promise<void>((resolve) => {
      const handler = (e: MessageEvent) => {
        if (e.data?.type === 'reset-done') {
          w.removeEventListener('message', handler)
          resolve()
        }
      }
      w.addEventListener('message', handler)
    })
    setState({ status: 'idle', ready: true })
  }, [])

  useEffect(() => () => {
    workerRef.current?.terminate()
    workerRef.current = null
  }, [])

  const canInterrupt = true

  return { state, canInterrupt, run, interrupt, restart }
}
