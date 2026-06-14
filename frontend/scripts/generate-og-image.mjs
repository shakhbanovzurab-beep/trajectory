// Генерирует OG-баннер 1200×630 → public/og-image.png через headless Chromium.
// Запуск: node scripts/generate-og-image.mjs
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const out = resolve(__dirname, '../public/og-image.png')

const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:1200px; height:630px; }
  body {
    font-family:'DejaVu Sans','Liberation Sans',system-ui,sans-serif;
    color:#fff; position:relative; overflow:hidden;
    background:radial-gradient(120% 120% at 85% 15%, #1e3a8a 0%, #0f172a 55%, #0b1120 100%);
  }
  .grid { position:absolute; inset:0; opacity:.18;
    background-image:linear-gradient(#1e293b 1px,transparent 1px),linear-gradient(90deg,#1e293b 1px,transparent 1px);
    background-size:48px 48px; mask-image:radial-gradient(120% 100% at 30% 40%,#000 30%,transparent 80%); }
  .curve { position:absolute; inset:0; }
  .wrap { position:absolute; inset:0; padding:72px 80px; display:flex; flex-direction:column; justify-content:space-between; }
  .brand { display:flex; align-items:center; gap:18px; }
  .dot { width:18px; height:18px; border-radius:50%; background:linear-gradient(135deg,#60a5fa,#2563eb); box-shadow:0 0 24px #2563eb; }
  .brand b { font-weight:900; font-size:40px; letter-spacing:-0.5px; }
  h1 { font-weight:900; font-size:74px; line-height:1.04; letter-spacing:-1.5px; max-width:980px; }
  h1 .accent { background:linear-gradient(135deg,#93c5fd,#2563eb); -webkit-background-clip:text; background-clip:text; color:transparent; }
  .sub { margin-top:22px; font-weight:600; font-size:30px; color:#cbd5e1; max-width:920px; line-height:1.35; }
  .foot { display:flex; align-items:center; justify-content:space-between; }
  .url { font-weight:800; font-size:32px; color:#fff; }
  .pill { font-weight:600; font-size:24px; color:#bfdbfe; border:1.5px solid #1d4ed8; background:#1e3a8a55; padding:12px 22px; border-radius:999px; }
</style></head>
<body>
  <div class="grid"></div>
  <svg class="curve" viewBox="0 0 1200 630" fill="none">
    <path d="M -40 600 C 360 600, 560 420, 760 280 S 1140 60, 1260 30" stroke="url(#g)" stroke-width="6" stroke-linecap="round" opacity="0.9"/>
    <circle cx="760" cy="280" r="10" fill="#93c5fd"/>
    <circle cx="1180" cy="64" r="14" fill="#2563eb"/>
    <defs><linearGradient id="g" x1="0" y1="630" x2="1200" y2="0">
      <stop stop-color="#1d4ed8" stop-opacity="0.2"/><stop offset="0.6" stop-color="#3b82f6"/><stop offset="1" stop-color="#93c5fd"/>
    </linearGradient></defs>
  </svg>
  <div class="wrap">
    <div class="brand"><span class="dot"></span><b>Траектория</b></div>
    <div>
      <h1>Первый шаг в <span class="accent">профессию строителя</span></h1>
      <div class="sub">Карьерные траектории, стажировки и первая работа для студентов ПГС, BIM, сметного дела и геодезии</div>
    </div>
    <div class="foot">
      <div class="url">x-trajectory.ru</div>
      <div class="pill">Бесплатно для студентов · по всей России</div>
    </div>
  </div>
</body></html>`

// PW_CHROME_PATH lets us point at an already-downloaded Chromium build when the
// bundled revision differs from the cached one (CI/sandbox). Falls back to default.
const browser = await chromium.launch(
  process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : {}
)
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
await page.setContent(html, { waitUntil: 'load' })
await page.waitForTimeout(300)
await page.screenshot({ path: out, type: 'png' })
await browser.close()
console.log('OG image written:', out)
