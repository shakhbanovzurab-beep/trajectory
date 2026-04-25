import { useRef, useEffect } from 'react'
import DOMPurify from 'dompurify'

interface SafeHtmlProps {
  html: string
  className?: string
}

export function SafeHtml({ html, className }: SafeHtmlProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = DOMPurify.sanitize(html, {
        FORBID_TAGS: ['img', 'picture', 'video', 'source', 'svg'],
        FORBID_ATTR: ['style'],
      })
    }
  }, [html])

  return <div ref={ref} className={className} />
}
