import { Camera, Compass, FileSpreadsheet, MapPin, PencilRuler } from 'lucide-react'
import { SideJobTemplate } from '@/src/lib/sideJobApi'

interface TemplateMeta {
  label: string
  Icon: typeof PencilRuler
  hint: string
}

export const TEMPLATES: Record<SideJobTemplate, TemplateMeta> = {
  drawing: { label: 'Чертёж', Icon: PencilRuler, hint: 'AutoCAD/PDF, готовый чертёж' },
  calculation: { label: 'Расчёт', Icon: FileSpreadsheet, hint: 'Excel/PDF, расчёт + описание' },
  fieldwork: { label: 'Выезд', Icon: MapPin, hint: 'Фото с гео + EXIF' },
  photo_report: { label: 'Фото-отчёт', Icon: Camera, hint: 'Не менее 5 фото с EXIF' },
  general: { label: 'Общая задача', Icon: Compass, hint: 'Произвольный формат сдачи' },
}
