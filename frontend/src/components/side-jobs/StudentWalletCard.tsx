import { useEffect, useState } from 'react'
import { Wallet } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { sideJobApi, WalletInfo } from '@/src/lib/sideJobApi'
import { toast } from 'sonner'

const moneyFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })

function formatNum(value: string): string {
  const n = Number(value)
  if (Number.isNaN(n)) return value
  return moneyFmt.format(n)
}

export default function StudentWalletCard() {
  const [wallets, setWallets] = useState<WalletInfo[]>([])

  useEffect(() => {
    sideJobApi.myWallets().then(setWallets).catch(() => null)
  }, [])

  const student = wallets.find(w => w.kind === 'student')
  if (!student || Number(student.balance) <= 0) return null

  return (
    <div className="rounded-lg border bg-card p-4 space-y-2">
      <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wide">
        <Wallet className="size-3.5" />Мой баланс
      </div>
      <p className="text-lg font-semibold">{formatNum(student.balance)} {student.currency}</p>
      <p className="text-[11px] text-muted-foreground">
        Сумма после удержания комиссии платформы (2%)
      </p>
      <Button
        size="sm" variant="outline" className="w-full"
        onClick={() => toast.message('Заявка на вывод принята — администратор обработает её в ближайшее время')}
      >
        Получить заработок
      </Button>
    </div>
  )
}
