import { useState, useRef } from 'react'
import { X, Plus, Smile, Check } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { cn } from '@/src/lib/utils'
import { Switch } from '@/src/components/ui/switch'
import Picker from '@emoji-mart/react'
import emojiData from '@emoji-mart/data'
import emojiI18nRu from '@emoji-mart/data/i18n/ru.json'
import { useAppStore } from '@/src/lib/store'
import type { PollData } from './PollCard.codec'

interface OptionItem { id: string; text: string }

interface Props {
  onSubmit: (poll: PollData) => void
  onClose: () => void
  ru: boolean
}

export default function PollCreateModal({ onSubmit, onClose, ru }: Props) {
  const { theme } = useAppStore()
  const idCounter = useRef(2)
  const [state, setState] = useState({
    question: '',
    options: [{ id: 'opt-0', text: '' }, { id: 'opt-1', text: '' }] as OptionItem[],
    multiple: false,
    quiz: false,
    correctIndex: null as number | null,
    emojiTarget: null as string | null,
  })
  const { question, options, multiple, quiz, correctIndex, emojiTarget } = state
  const set = (patch: Partial<typeof state>) => setState(s => ({ ...s, ...patch }))

  const addOption = () => {
    if (options.length < 12) {
      set({ options: [...options, { id: `opt-${idCounter.current++}`, text: '' }] })
    }
  }

  const removeOption = (id: string) => {
    if (options.length <= 2) return
    const idx = options.findIndex(o => o.id === id)
    const newOptions = options.filter(o => o.id !== id)
    let newCorrect = correctIndex
    if (correctIndex !== null) {
      if (idx === correctIndex) newCorrect = null
      else if (idx < correctIndex) newCorrect = correctIndex - 1
    }
    set({ options: newOptions, correctIndex: newCorrect })
  }

  const updateOption = (id: string, value: string) => {
    set({ options: options.map(o => o.id === id ? { ...o, text: value } : o) })
  }

  const handleEmojiSelect = (emoji: { native: string }) => {
    if (!emojiTarget) return
    if (emojiTarget === 'question') {
      set({ question: question + emoji.native })
    } else {
      const opt = options.find(o => o.id === emojiTarget)
      if (opt) updateOption(emojiTarget, opt.text + emoji.native)
    }
  }

  const toggleEmoji = (target: string) => {
    set({ emojiTarget: emojiTarget === target ? null : target })
  }

  const filledOptions = options.filter(o => o.text.trim())
  const canSubmit = question.trim() && filledOptions.length >= 2 && (!quiz || correctIndex !== null)

  const handleSubmit = () => {
    if (!canSubmit) return
    onSubmit({
      question: question.trim(),
      options: filledOptions.map(o => o.text.trim()),
      multiple,
      quiz,
      correctIndex: quiz ? correctIndex ?? undefined : undefined,
    })
  }

  return (
    <div role="dialog" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50" onClick={onClose} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div
        role="presentation"
        className="relative w-full max-w-md"
        onClick={e => e.stopPropagation()}
      >
        {/* Emoji picker overlay — on top of the modal */}
        {emojiTarget && (
          <div
            className="absolute inset-0 flex items-center justify-center z-50 bg-background rounded-2xl"
            onMouseLeave={() => set({ emojiTarget: null })}
          >
            <Picker
              data={emojiData}
              i18n={ru ? emojiI18nRu : undefined}
              onEmojiSelect={handleEmojiSelect}
              theme={theme}
              locale={ru ? 'ru' : 'en'}
              previewPosition="none"
              skinTonePosition="none"
              maxFrequentRows={1}
              perLine={8}
            />
          </div>
        )}

        {/* Modal body */}
        <div className="bg-background rounded-t-2xl sm:rounded-2xl w-full max-h-[80vh] overflow-y-auto">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground">
              <X className="size-5" />
            </button>
            <h3 className="font-semibold">{ru ? 'Новый опрос' : 'New Poll'}</h3>
            <div className="w-5" />
          </div>

          <div className="p-4 space-y-4">
            <div className="relative">
              <input aria-label="Текст вопроса"
                value={question}
                onChange={e => set({ question: e.target.value })}
                placeholder={ru ? 'Текст вопроса' : 'Question text'}
                className="w-full px-4 py-3 rounded-xl bg-muted text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 pr-10"
                maxLength={300}
              />
              <button
                type="button"
                onClick={() => toggleEmoji('question')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                <Smile className="size-5" />
              </button>
            </div>

            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase mb-2">
                {ru ? 'Варианты ответа' : 'Answer options'}
              </p>
              <div className="space-y-2 bg-muted/50 rounded-xl p-3">
                {options.map((opt, idx) => (
                  <div key={opt.id} className="flex items-center gap-2">
                    {quiz && (
                      <button
                        type="button"
                        onClick={() => set({ correctIndex: correctIndex === idx ? null : idx })}
                        className={cn(
                          "size-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                          correctIndex === idx
                            ? "bg-green-500 border-green-500"
                            : "border-muted-foreground/40 hover:border-green-500/60",
                        )}
                        title={ru ? 'Правильный ответ' : 'Correct answer'}
                      >
                        {correctIndex === idx && <Check className="size-3 text-white" />}
                      </button>
                    )}
                    <input aria-label="Ответ"
                      value={opt.text}
                      onChange={e => updateOption(opt.id, e.target.value)}
                      placeholder={ru ? 'Ответ' : 'Option'}
                      className="flex-1 px-3 py-2 rounded-lg bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                      maxLength={100}
                    />
                    <button
                      type="button"
                      onClick={() => toggleEmoji(opt.id)}
                      className="text-muted-foreground hover:text-foreground shrink-0 transition-colors"
                    >
                      <Smile className="size-4" />
                    </button>
                    {options.length > 2 && (
                      <button type="button"
                        onClick={() => removeOption(opt.id)}
                        className="text-muted-foreground hover:text-destructive shrink-0"
                      >
                        <X className="size-4" />
                      </button>
                    )}
                  </div>
                ))}

                {options.length < 12 && (
                  <button type="button"
                    onClick={addOption}
                    className="flex items-center gap-2 text-sm text-primary hover:text-primary/80 py-1"
                  >
                    <Plus className="size-4" />
                    {ru ? 'Добавить ответ' : 'Add option'}
                  </button>
                )}
                <p className="text-xs text-muted-foreground">
                  {ru
                    ? `Можно добавить ещё ${12 - options.length} вариантов ответа.`
                    : `${12 - options.length} more options available.`}
                </p>
              </div>
            </div>

            <div className="space-y-3 bg-muted/50 rounded-xl p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm">{ru ? 'Выбор нескольких ответов' : 'Multiple choice'}</span>
                <Switch checked={multiple} onCheckedChange={v => set({ multiple: v })} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">{ru ? 'Режим викторины' : 'Quiz mode'}</span>
                <Switch checked={quiz} onCheckedChange={v => set({ quiz: v })} />
              </div>
              {quiz && (
                <p className="text-xs text-muted-foreground">
                  {ru
                    ? `Отметьте правильный ответ зелёным кружком слева.${correctIndex === null ? ' ⚠️ Правильный ответ не выбран!' : ''}`
                    : `Mark the correct answer with the green circle on the left.${correctIndex === null ? ' ⚠️ No correct answer selected!' : ''}`}
                </p>
              )}
            </div>

            <Button
              onClick={handleSubmit}
              disabled={!canSubmit}
              className="w-full rounded-xl"
              size="lg"
            >
              {ru ? 'Отправить' : 'Submit'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
