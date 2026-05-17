#!/usr/bin/env node
// Builds legal documents from /legal/{ru,en}/*.md into
// frontend/public/legal/{ru,en}/*.{html,md} + versions.json per locale.
// Run via `predev` / `prebuild` hooks.

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { marked } from 'marked'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(__dirname, '..', '..')
const FRONTEND_ROOT = join(__dirname, '..')
const OUT_ROOT = join(FRONTEND_ROOT, 'public', 'legal')

function resolveSrc() {
  for (const candidate of [join(REPO_ROOT, 'legal'), '/legal']) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error('legal/ source directory not found (tried repo root and /legal)')
}
const SRC_ROOT = resolveSrc()

const LOCALES = ['ru', 'en']
const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/

function parseFrontmatter(raw) {
  const m = raw.match(FRONTMATTER_RE)
  if (!m) throw new Error('Missing frontmatter')
  const meta = {}
  for (const line of m[1].split('\n')) {
    const idx = line.indexOf(':')
    if (idx < 0) continue
    const k = line.slice(0, idx).trim()
    const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
    meta[k] = v
  }
  return { meta, body: m[2] }
}

function wrap(title, bodyHtml, version, locale) {
  const lang = locale === 'en' ? 'en' : 'ru'
  const homeLabel = locale === 'en' ? 'Home' : 'На главную'
  const brand = locale === 'en' ? 'Trajectory' : 'Траектория'
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>${title} · ${brand}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="version" content="${version}">
<meta name="color-scheme" content="light dark">
<style>
*, *::before, *::after { box-sizing: border-box; }
html { color-scheme: light dark; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif;
  font-size: 16px;
  line-height: 1.65;
  color: #111827;
  background: #ffffff;
  -webkit-font-smoothing: antialiased;
}
@media (prefers-color-scheme: dark) {
  body { color: #e5e7eb; background: #0a0a0a; }
  .site-header { border-color: #1f2937; }
  a { color: #60a5fa; }
  code { background: #1f2937; color: #e5e7eb; }
  hr { border-color: #1f2937; }
}
.site-header {
  border-bottom: 1px solid #e5e7eb;
  padding: 14px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: sticky;
  top: 0;
  background: inherit;
  backdrop-filter: saturate(140%) blur(6px);
}
.site-header .brand { font-weight: 700; letter-spacing: -0.01em; font-size: 18px; text-decoration: none; color: inherit; }
.site-header a.home-link { font-size: 14px; text-decoration: none; color: inherit; opacity: 0.75; }
.site-header a.home-link:hover { opacity: 1; }
main.legal-doc {
  max-width: 760px;
  margin: 0 auto;
  padding: 40px 20px 80px;
}
.legal-doc h1 {
  font-size: 1.875rem; font-weight: 700; letter-spacing: -0.01em;
  margin: 0 0 1rem;
}
.legal-doc h2 { font-size: 1.25rem; font-weight: 600; margin: 2rem 0 0.75rem; }
.legal-doc h3 { font-size: 1.05rem; font-weight: 600; margin: 1.5rem 0 0.5rem; }
.legal-doc p, .legal-doc li { margin: 0.6rem 0; }
.legal-doc ul, .legal-doc ol { padding-left: 1.5rem; }
.legal-doc strong { font-weight: 600; }
.legal-doc a { color: #2563eb; text-decoration: underline; text-underline-offset: 2px; }
.legal-doc a:hover { opacity: 0.85; }
.legal-doc code { background: #f3f4f6; padding: 0.1em 0.35em; border-radius: 4px; font-size: 0.88em; }
.legal-doc hr { border: 0; border-top: 1px solid #e5e7eb; margin: 2rem 0; }
.legal-doc blockquote { border-left: 3px solid rgba(37, 99, 235, 0.4); padding-left: 1rem; margin: 1rem 0; color: #6b7280; }
.site-footer { text-align: center; padding: 24px 20px; font-size: 12px; opacity: 0.65; border-top: 1px solid #e5e7eb; }
@media (prefers-color-scheme: dark) { .site-footer { border-color: #1f2937; } }
</style>
</head>
<body>
<header class="site-header">
  <a href="/" class="brand">${brand}</a>
  <a href="/" class="home-link">← ${homeLabel}</a>
</header>
<main class="legal-doc">
${bodyHtml}
</main>
<footer class="site-footer">© ${new Date().getFullYear()} ${brand} · info@x-trajectory.ru · v${version}</footer>
</body>
</html>
`
}

function buildLocale(locale) {
  const src = join(SRC_ROOT, locale)
  const out = join(OUT_ROOT, locale)
  if (!existsSync(src)) {
    console.warn(`  legal: skipping ${locale} — source missing (${src})`)
    return null
  }
  if (existsSync(out)) rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const files = readdirSync(src).filter(f => f.endsWith('.md'))
  const versions = {}
  for (const file of files) {
    const raw = readFileSync(join(src, file), 'utf8')
    const { meta, body } = parseFrontmatter(raw)
    const slug = meta.slug || basename(file, '.md')
    const html = marked.parse(body)
    writeFileSync(join(out, `${slug}.html`), wrap(meta.title || slug, html, meta.version || '', locale))
    writeFileSync(join(out, `${slug}.md`), body)
    versions[meta.type || slug] = meta.version || ''
    console.log(`  legal: ${locale}/${slug}.html + .md (${meta.version})`)
  }
  writeFileSync(join(out, 'versions.json'), JSON.stringify(versions, null, 2) + '\n')
  return versions
}

function main() {
  if (!existsSync(OUT_ROOT)) mkdirSync(OUT_ROOT, { recursive: true })
  const aggregate = {}
  for (const locale of LOCALES) {
    const v = buildLocale(locale)
    if (v) aggregate[locale] = v
  }
  const canonical = aggregate.ru || aggregate.en || {}
  writeFileSync(join(OUT_ROOT, 'versions.json'), JSON.stringify(canonical, null, 2) + '\n')
  console.log(`  legal: versions.json (canonical from ${aggregate.ru ? 'ru' : 'en'})`)
}

main()
