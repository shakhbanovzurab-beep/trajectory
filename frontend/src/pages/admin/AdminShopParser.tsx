import { useQuery } from '@tanstack/react-query'
import { useState, useCallback, useReducer } from 'react'
import { Link } from 'react-router-dom'
import { Download, CheckCircle2, XCircle, Loader2, ArrowLeft, Pencil } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Textarea } from '@/src/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select'
import { Badge } from '@/src/components/ui/badge'
import { shopApi, type ParseResult } from '@/src/lib/shopApi'
import { toast } from 'sonner'

const SUPPORTED_SITES = [
  { domain: 'piter.com', name: 'Питер' },
  { domain: 'dmkpress.com', name: 'ДМК Пресс' },
  { domain: 'bhv.ru', name: 'БХВ-Петербург' },
  { domain: 'alpinabook.ru', name: 'Альпина' },
  { domain: 'eksmo.ru', name: 'Эксмо' },
]

function ResultItem({ result }: { result: ParseResult }) {
  return (
    <Card>
      <CardContent className="p-4 flex items-center gap-3">
        {result.success ? (
          <CheckCircle2 size={20} className="text-green-500 shrink-0" />
        ) : (
          <XCircle size={20} className="text-destructive shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          {result.success ? (
            <>
              <div className="font-medium truncate">{result.title}</div>
              <div className="text-sm text-muted-foreground truncate">{result.url}</div>
            </>
          ) : (
            <>
              <div className="text-sm text-destructive">{result.error}</div>
              <div className="text-sm text-muted-foreground truncate">{result.url}</div>
            </>
          )}
        </div>
        {result.success && result.product_id && (
          <Link to={`/admin/shop/products/${result.product_id}/edit`} className="p-2 rounded hover:bg-muted shrink-0">
            <Pencil size={16} />
          </Link>
        )}
      </CardContent>
    </Card>
  )
}

function ProgressBar({ current, total, created }: { current: number; total: number; created: number }) {
  const pct = total > 0 ? Math.round((current / total) * 100) : 0
  const failed = current - created
  return (
    <Card>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span>Обработано: {current} / {total}</span>
          <span className="flex gap-3">
            <span className="text-green-600">{created} загружено</span>
            {failed > 0 && <span className="text-destructive">{failed} ошибок</span>}
          </span>
        </div>
        <div className="h-2 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </CardContent>
    </Card>
  )
}

type ParseState = {
  isParsing: boolean
  results: ParseResult[]
  progress: { current: number; total: number; created: number }
}

type ParseAction =
  | { type: 'start'; total: number }
  | { type: 'item'; result: ParseResult; index: number; created: number; total: number }
  | { type: 'done' }

function parseReducer(state: ParseState, action: ParseAction): ParseState {
  switch (action.type) {
    case 'start': return { isParsing: true, results: [], progress: { current: 0, total: action.total, created: 0 } }
    case 'item': return { ...state, results: [...state.results, action.result], progress: { current: action.index + 1, total: action.total, created: action.created } }
    case 'done': return { ...state, isParsing: false }
  }
}

const INITIAL_STATE: ParseState = { isParsing: false, results: [], progress: { current: 0, total: 0, created: 0 } }

export default function AdminShopParser() {
  const [urls, setUrls] = useState('')
  const [categoryId, setCategoryId] = useState<string>('')
  const [state, dispatch] = useReducer(parseReducer, INITIAL_STATE)

  const { data: categories } = useQuery({
    queryKey: ['admin', 'shop', 'categories'],
    queryFn: shopApi.adminGetCategories,
  })

  const startParse = useCallback(async () => {
    const urlList = urls.split('\n').flatMap(u => { const v = u.trim(); return v ? [v] : [] })
    if (!urlList.length) { toast.error('Введите хотя бы одну ссылку'); return }

    dispatch({ type: 'start', total: urlList.length })

    try {
      await shopApi.adminParseBooks(urlList, categoryId || undefined, (ev) => {
        dispatch({ type: 'item', result: ev.result, index: ev.index, created: ev.created, total: ev.total })
      })
      toast.success('Парсинг завершён')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ошибка парсинга')
    } finally {
      dispatch({ type: 'done' })
    }
  }, [urls, categoryId])

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/admin/shop/products" className="p-2 rounded hover:bg-muted"><ArrowLeft size={18} /></Link>
        <h1 className="text-2xl font-bold">Парсер книг</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ссылки для парсинга</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            value={urls}
            onChange={e => setUrls(e.target.value)}
            placeholder={'Вставьте ссылки (по одной на строку)\nhttps://www.piter.com/collection/all/product/...'}
            rows={6}
          />

          <div className="flex items-end gap-4 flex-wrap">
            <div className="w-64">
              <label htmlFor="parser-category" className="text-sm font-medium text-muted-foreground mb-1 block">Категория</label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger><SelectValue placeholder="Авто (Книги)" /></SelectTrigger>
                <SelectContent>
                  {(categories || []).map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <button
              onClick={startParse}
              disabled={state.isParsing || !urls.trim()}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm flex items-center gap-2 disabled:opacity-50"
            >
              {state.isParsing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {state.isParsing ? 'Загрузка...' : 'Загрузить'}
            </button>
          </div>

          <div className="text-xs text-muted-foreground">
            Поддерживаемые сайты: {SUPPORTED_SITES.map(s => s.name).join(', ')}
          </div>
        </CardContent>
      </Card>

      {(state.isParsing || state.results.length > 0) && state.progress.total > 0 && (
        <ProgressBar current={state.progress.current} total={state.progress.total} created={state.progress.created} />
      )}

      {state.results.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold">Результаты</h2>
            <Badge variant="secondary">{state.progress.created} / {state.progress.current}</Badge>
            {state.progress.current - state.progress.created > 0 && (
              <Badge variant="destructive">{state.progress.current - state.progress.created} ошибок</Badge>
            )}
          </div>
          <div className="space-y-2">
            {state.results.map(r => <ResultItem key={r.url} result={r} />)}
          </div>
        </div>
      )}
    </div>
  )
}
