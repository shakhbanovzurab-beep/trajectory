import { useEffect } from 'react'

interface SeoMeta {
  title: string
  description?: string
  canonical?: string
}

function _setMetaContent(attr: string, val: string, content: string) {
  let el = document.querySelector(`meta[${attr}="${val}"]`) as HTMLMetaElement | null
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, val)
    document.head.appendChild(el)
  }
  el.content = content
}

function _setCanonical(href: string) {
  let el = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null
  if (!el) {
    el = document.createElement('link')
    el.rel = 'canonical'
    document.head.appendChild(el)
  }
  el.href = href
}

export function useSeoMeta({ title, description, canonical }: SeoMeta) {
  useEffect(() => {
    document.title = title
    _setMetaContent('property', 'og:title', title)
    if (description) {
      _setMetaContent('name', 'description', description)
      _setMetaContent('property', 'og:description', description)
    }
    if (canonical) {
      _setCanonical(canonical)
      _setMetaContent('property', 'og:url', canonical)
    }
  }, [title, description, canonical])
}
