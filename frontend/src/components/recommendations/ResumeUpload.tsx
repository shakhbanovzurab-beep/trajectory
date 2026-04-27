import { useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import { Upload, FileText, X } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { Button } from '@/src/components/ui/button'

interface ResumeUploadProps {
  onUpload: (file: File) => void
}

export default function ResumeUpload({ onUpload }: ResumeUploadProps) {
  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      onUpload(acceptedFiles[0])
    }
  }, [onUpload])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
    },
    maxFiles: 1,
    multiple: false,
  } as any)

  return (
    <div className="w-full">
      <div
        {...getRootProps()}
        className={cn(
          "relative border-2 border-dashed rounded-2xl p-16 transition-all duration-200 cursor-pointer flex flex-col items-center justify-center text-center",
          isDragActive 
            ? "border-primary bg-primary/5 scale-[1.01]" 
            : "border-muted-foreground/25 hover:border-primary/50 hover:bg-accent/50"
        )}
      >
        <input {...getInputProps()} />
        
        <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mb-6">
          <Upload className="w-8 h-8 text-primary" />
        </div>

        <h3 className="text-2xl font-semibold mb-2">
          {isDragActive ? "Перетащите резюме сюда" : "Перетащите ваше резюме"}
        </h3>
        <p className="text-muted-foreground mb-8 max-w-sm">
          Поддерживаются форматы PDF и DOCX. Ваши данные обрабатываются безопасно и не сохраняются.
        </p>

        <Button size="lg" className="px-8">
          Выбрать файл
        </Button>

        <div className="mt-8 flex items-center gap-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-1">
            <FileText className="w-4 h-4" />
            PDF
          </div>
          <div className="w-1 h-1 bg-muted-foreground/30 rounded-full"></div>
          <div className="flex items-center gap-1">
            <FileText className="w-4 h-4" />
            DOCX
          </div>
        </div>
      </div>
    </div>
  )
}
