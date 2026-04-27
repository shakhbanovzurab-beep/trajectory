import { Textarea } from '@/src/components/ui/textarea'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import ChipInput from './ChipInput'
import type { PythonContent } from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: PythonContent
  onChange: (value: PythonContent) => void
}

export default function PythonContentEditor({ value, onChange }: Props) {
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">Стартовый код</p>
        <div className="rounded-md border border-border overflow-hidden">
          <InlineCodeEditor
            value={value.starter_code}
            onChange={(v) => onChange({ ...value, starter_code: v })}
            language="python"
            height="260px"
            showLineNumbers
          />
        </div>
      </div>
      <ChipInput
        label="Пакеты Pyodide (numpy, pandas, …)"
        values={value.packages}
        onChange={(packages) => onChange({ ...value, packages })}
        placeholder="Название пакета"
      />
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Подсказка для студента (markdown)
        </span>
        <Textarea
          rows={3}
          value={value.hint ?? ''}
          onChange={(e) => onChange({ ...value, hint: e.target.value })}
          placeholder="Используйте `np.arange` для…"
        />
      </label>
      <details className="rounded-md border border-border bg-muted/30 px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">
          Автопроверка (опционально)
        </summary>
        <div className="mt-3 space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              Эталонный stdout (простой случай)
            </span>
            <Textarea
              rows={3}
              value={value.expected_output ?? ''}
              onChange={(e) => onChange({ ...value, expected_output: e.target.value })}
              placeholder="Что должно быть в print() студента."
              className="font-mono text-xs"
            />
          </label>
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              pytest-тесты (для экспертов)
            </p>
            <div className="rounded-md border border-border overflow-hidden">
              <InlineCodeEditor
                value={value.tests ?? ''}
                onChange={(v) => onChange({ ...value, tests: v })}
                language="python"
                height="160px"
                minimal
                showLineNumbers
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Тесты импортируют решение как `from solution import …` и прогоняются
              в Pyodide. Функции должны начинаться с `test_`.
            </p>
          </div>
        </div>
      </details>
    </div>
  )
}
