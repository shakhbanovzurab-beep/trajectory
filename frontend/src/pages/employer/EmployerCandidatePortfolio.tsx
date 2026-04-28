import { useEffect, useState, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, FolderOpen, Folder, FileText, Download, Eye, HardDrive } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { Button } from '@/src/components/ui/button'
import { toast } from 'sonner'

interface FileItem {
  id: string
  name: string
  is_folder: boolean
  parent_id: string | null
  size: number
  mime_type: string | null
  created_at: string
  short_url: string | null
}

interface Stats {
  used_bytes: number
  limit_bytes: number
  file_count: number
}

interface Crumb {
  id: string | null
  name: string
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export default function EmployerCandidatePortfolio() {
  const { studentId } = useParams<{ studentId: string }>()
  const navigate = useNavigate()
  const { token, language } = useAppStore()
  const ru = language === 'ru'
  const headers = token ? { Authorization: `Bearer ${token}` } : {}

  const [files, setFiles] = useState<FileItem[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ id: null, name: ru ? 'Портфолио' : 'Portfolio' }])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const currentId = crumbs[crumbs.length - 1].id

  const load = useCallback(async () => {
    if (!studentId) return
    setLoading(true)
    setError(null)
    try {
      const qs = currentId ? `?parent_id=${currentId}` : ''
      const res = await fetch(`/api/student/portfolio/by-student/${studentId}/list${qs}`, { headers })
      if (res.status === 403) {
        setError(ru ? 'Студент не дал согласие на просмотр портфолио' : 'Student has not consented to portfolio visibility')
        setFiles([])
        return
      }
      if (!res.ok) {
        setError(ru ? 'Не удалось загрузить файлы' : 'Failed to load files')
        return
      }
      setFiles(await res.json())
    } finally {
      setLoading(false)
    }
  }, [studentId, currentId, ru, token])

  const loadStats = useCallback(async () => {
    if (!studentId) return
    try {
      const res = await fetch(`/api/student/portfolio/by-student/${studentId}/storage-stats`, { headers })
      if (res.ok) setStats(await res.json())
    } catch { /* ignore */ }
  }, [studentId, token])

  useEffect(() => { load(); loadStats() }, [load, loadStats])

  const openItem = (file: FileItem) => {
    if (file.is_folder) {
      setCrumbs([...crumbs, { id: file.id, name: file.name }])
    }
  }

  const navCrumb = (idx: number) => setCrumbs(crumbs.slice(0, idx + 1))

  const downloadFile = async (file: FileItem) => {
    try {
      const res = await fetch(`/api/student/portfolio/by-student/${studentId}/download-url/${file.id}`, { headers })
      if (!res.ok) {
        toast.error(ru ? 'Не удалось получить ссылку' : 'Failed to get URL')
        return
      }
      const data = await res.json()
      window.open(data.url, '_blank')
    } catch {
      toast.error(ru ? 'Ошибка сети' : 'Network error')
    }
  }

  const previewFile = async (file: FileItem) => {
    if (file.is_folder) return
    try {
      const res = await fetch(`/api/student/portfolio/by-student/${studentId}/content/${file.id}`, { headers })
      if (!res.ok) {
        toast.error(ru ? 'Не удалось открыть файл' : 'Failed to open file')
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank')
    } catch {
      toast.error(ru ? 'Ошибка сети' : 'Network error')
    }
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="w-4 h-4 mr-1" />
          {ru ? 'Назад' : 'Back'}
        </Button>
        <div className="flex flex-col items-center justify-center py-24 text-center gap-4">
          <HardDrive className="w-12 h-12 text-muted-foreground opacity-40" />
          <p className="text-muted-foreground text-sm max-w-md">{error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="w-4 h-4 mr-1" />
          {ru ? 'Назад' : 'Back'}
        </Button>
        {stats && (
          <p className="text-xs text-muted-foreground">
            {stats.file_count} {ru ? 'файлов' : 'files'} · {formatBytes(stats.used_bytes)}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1 text-sm">
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <span className="text-muted-foreground">/</span>}
            <button
              className={`hover:underline ${i === crumbs.length - 1 ? 'font-medium' : 'text-muted-foreground'}`}
              onClick={() => navCrumb(i)}
            >
              {c.name}
            </button>
          </span>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">{ru ? 'Загрузка...' : 'Loading...'}</p>
      ) : files.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center gap-3">
          <FolderOpen className="w-10 h-10 text-muted-foreground opacity-40" />
          <p className="text-muted-foreground text-sm">{ru ? 'В этой папке пусто' : 'This folder is empty'}</p>
        </div>
      ) : (
        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr className="text-left">
                <th className="p-3 font-medium">{ru ? 'Имя' : 'Name'}</th>
                <th className="p-3 font-medium hidden sm:table-cell">{ru ? 'Размер' : 'Size'}</th>
                <th className="p-3 font-medium hidden md:table-cell">{ru ? 'Дата' : 'Date'}</th>
                <th className="p-3 font-medium text-right">{ru ? 'Действия' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {files.map(f => (
                <tr
                  key={f.id}
                  className="border-t hover:bg-accent/40 cursor-pointer"
                  onClick={() => openItem(f)}
                >
                  <td className="p-3 flex items-center gap-2">
                    {f.is_folder ? (
                      <Folder className="w-4 h-4 text-blue-500" />
                    ) : (
                      <FileText className="w-4 h-4 text-muted-foreground" />
                    )}
                    <span>{f.name}</span>
                  </td>
                  <td className="p-3 hidden sm:table-cell text-muted-foreground">
                    {f.is_folder ? '—' : formatBytes(f.size)}
                  </td>
                  <td className="p-3 hidden md:table-cell text-muted-foreground">
                    {new Date(f.created_at).toLocaleDateString()}
                  </td>
                  <td className="p-3 text-right" onClick={e => e.stopPropagation()}>
                    {!f.is_folder && (
                      <div className="flex gap-1 justify-end">
                        <Button variant="ghost" size="icon" onClick={() => previewFile(f)} title={ru ? 'Просмотр' : 'Preview'}>
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => downloadFile(f)} title={ru ? 'Скачать' : 'Download'}>
                          <Download className="w-4 h-4" />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
