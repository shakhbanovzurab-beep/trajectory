import AnswerBanner from './AnswerBanner'

interface Props {
  passed: boolean | null
  message: string | null | undefined
  xpGain?: number
}

export default function VerdictBanner({ passed, message, xpGain }: Props) {
  if (passed === null) return null
  const body = passed && xpGain
    ? `${message || 'Ваш ответ правильный'} (+${xpGain} XP)`
    : message || (passed ? 'Ваш ответ правильный' : 'Попробуйте ещё раз')
  return (
    <AnswerBanner
      tone={passed ? 'correct' : 'wrong'}
      title={passed ? 'Ваш ответ правильный' : 'Ответ неверный'}
      body={body}
    />
  )
}
