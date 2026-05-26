import { SideJobStatus } from '@/src/lib/sideJobApi'

export const STATUS_LABELS: Record<SideJobStatus, string> = {
  DRAFT: 'Черновик',
  PUBLISHED: 'Опубликована',
  MATCHING: 'Подбор',
  IN_PROGRESS: 'В работе',
  SUBMITTED: 'Сдана',
  REVIEW: 'На проверке',
  REVISION: 'На доработке',
  ACCEPTED: 'Принята',
  PAID: 'Оплачено',
  CLOSED: 'Завершена',
  CANCELLED: 'Отменена',
  DISPUTED: 'Спор',
  ARBITRATION: 'Арбитраж',
  RESOLVED: 'Разрешено',
}
