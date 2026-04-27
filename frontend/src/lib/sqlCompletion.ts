/**
 * Monaco completion provider for SQL steps. Pulls the schema of the learning
 * database (student) once per 60 seconds and feeds tables/columns as context-
 * aware suggestions.
 */

import { learnApi, type SqlSchemaNamespace } from '@/src/lib/learnApi'

const SQL_KEYWORDS = [
  'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER',
  'ON', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'AS',
  'INSERT INTO', 'UPDATE', 'DELETE', 'VALUES', 'AND', 'OR', 'NOT',
  'IS NULL', 'IS NOT NULL', 'IN', 'EXISTS', 'BETWEEN', 'LIKE', 'ILIKE',
  'DISTINCT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END',
  'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'CAST', 'COALESCE',
]

let _cached: SqlSchemaNamespace[] | null = null
let _fetchedAt = 0
let _inflight: Promise<SqlSchemaNamespace[]> | null = null

async function _getSchemas(): Promise<SqlSchemaNamespace[]> {
  const fresh = Date.now() - _fetchedAt < 60_000
  if (_cached && fresh) return _cached
  if (_inflight) return _inflight
  _inflight = learnApi.getSqlSchema()
    .then((r) => {
      _cached = r.schemas ?? []
      _fetchedAt = Date.now()
      return _cached
    })
    .catch(() => _cached ?? [])
    .finally(() => { _inflight = null })
  return _inflight
}

type MonacoNamespace = {
  languages: {
    CompletionItemKind: Record<string, number>
    registerCompletionItemProvider: (
      lang: string,
      provider: {
        triggerCharacters: string[]
        provideCompletionItems: (model: {
          getValueInRange: (range: unknown) => string
          getWordUntilPosition: (position: unknown) => {
            word: string; startColumn: number; endColumn: number
          }
        }, position: { lineNumber: number; column: number }) => {
          suggestions: Array<{
            label: string
            kind: number
            insertText: string
            range: {
              startLineNumber: number; startColumn: number
              endLineNumber: number; endColumn: number
            }
            detail?: string
          }>
        }
      },
    ) => { dispose: () => void }
  }
}

function _tableSuggestions(
  schemas: SqlSchemaNamespace[], kind: number,
): Array<{ label: string; insertText: string; detail: string; kind: number }> {
  const out: Array<{ label: string; insertText: string; detail: string; kind: number }> = []
  for (const s of schemas) {
    for (const t of s.tables) {
      const qualified = s.name === 'public' ? t.name : `${s.name}.${t.name}`
      out.push({
        label: qualified,
        insertText: qualified,
        detail: `${t.columns.length} cols`,
        kind,
      })
    }
  }
  return out
}

function _columnSuggestions(
  schemas: SqlSchemaNamespace[], kind: number,
): Array<{ label: string; insertText: string; detail: string; kind: number }> {
  const seen = new Set<string>()
  const out: Array<{ label: string; insertText: string; detail: string; kind: number }> = []
  for (const s of schemas) {
    for (const t of s.tables) {
      for (const c of t.columns) {
        if (seen.has(c.name)) continue
        seen.add(c.name)
        out.push({ label: c.name, insertText: c.name, detail: c.type, kind })
      }
    }
  }
  return out
}

function _keywordSuggestions(
  kind: number,
): Array<{ label: string; insertText: string; detail: string; kind: number }> {
  return SQL_KEYWORDS.map((k) => ({
    label: k, insertText: k, detail: 'SQL', kind,
  }))
}

export function registerSqlCompletion(monaco: unknown): () => void {
  const m = monaco as MonacoNamespace
  const kinds = m.languages.CompletionItemKind
  // Kick off schema fetch eagerly so suggestions are warm on first keystroke.
  _getSchemas().catch(() => { /* non-fatal */ })
  const provider = m.languages.registerCompletionItemProvider('sql', {
    triggerCharacters: [' ', '.', '\n'],
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position)
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      }
      const keywordKind = kinds.Keyword ?? 14
      const tableKind = kinds.Struct ?? kinds.Class ?? 23
      const columnKind = kinds.Field ?? 5
      const schemas = _cached ?? []
      const suggestions = [
        ..._keywordSuggestions(keywordKind),
        ..._tableSuggestions(schemas, tableKind),
        ..._columnSuggestions(schemas, columnKind),
      ].map((s) => ({ ...s, range }))
      return { suggestions }
    },
  })
  return () => provider.dispose()
}
