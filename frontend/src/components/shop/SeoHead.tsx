import { useEffect } from 'react'

interface SeoHeadProps {
  title: string
  description?: string
  canonical?: string
  image?: string
  type?: 'website' | 'product' | 'article'
  jsonLd?: Record<string, unknown> | Record<string, unknown>[]
}

const JSON_LD_ID = 'seo-head-jsonld'

function upsertMeta(selector: string, attrs: Record<string, string>) {
  let el = document.head.querySelector<HTMLMetaElement>(selector)
  if (!el) {
    el = document.createElement('meta')
    for (const [k, v] of Object.entries(attrs)) {
      if (k !== 'content') el.setAttribute(k, v)
    }
    document.head.appendChild(el)
  }
  if (attrs.content) el.setAttribute('content', attrs.content)
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', rel)
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

function writeJsonLd(data: SeoHeadProps['jsonLd']) {
  const existing = document.head.querySelector(`script#${JSON_LD_ID}`)
  if (existing) existing.remove()
  if (!data) return
  const script = document.createElement('script')
  script.type = 'application/ld+json'
  script.id = JSON_LD_ID
  script.text = JSON.stringify(data)
  document.head.appendChild(script)
}

export function SeoHead({
  title, description, canonical, image, type = 'website', jsonLd,
}: SeoHeadProps) {
  useEffect(() => {
    const fullTitle = title.includes('Datrix') ? title : `${title} — Datrix Shop`
    document.title = fullTitle

    if (description) {
      upsertMeta('meta[name="description"]', {
        name: 'description', content: description,
      })
    }
    upsertMeta('meta[property="og:title"]', {
      property: 'og:title', content: fullTitle,
    })
    upsertMeta('meta[property="og:type"]', {
      property: 'og:type', content: type,
    })
    if (description) {
      upsertMeta('meta[property="og:description"]', {
        property: 'og:description', content: description,
      })
    }
    if (image) {
      upsertMeta('meta[property="og:image"]', {
        property: 'og:image', content: image,
      })
    }
    upsertMeta('meta[name="twitter:card"]', {
      name: 'twitter:card', content: image ? 'summary_large_image' : 'summary',
    })
    upsertMeta('meta[name="twitter:title"]', {
      name: 'twitter:title', content: fullTitle,
    })
    if (description) {
      upsertMeta('meta[name="twitter:description"]', {
        name: 'twitter:description', content: description,
      })
    }

    const url = canonical || window.location.href
    upsertLink('canonical', url)
    upsertMeta('meta[property="og:url"]', {
      property: 'og:url', content: url,
    })

    writeJsonLd(jsonLd)
  }, [title, description, canonical, image, type, jsonLd])

  return null
}
