// Galat dari APLIKASI v2 (bukan galat runner) per langkah: respons API >= 400 beserta isinya,
// console.error, dan exception halaman. Bagian murni (potong isi, saring noise, teks untuk chat)
// diuji Vitest; pemasangan ke jendela ada di requests.ts.
import { anonimPath } from './requests.ts'
import type { GalatV2, RunResult } from './run-types.ts'

/** Batas isi respons yang disimpan (karakter) — cukup untuk pesan validasi, tidak membengkakkan result.json. */
export const BATAS_ISI = 4096

/** Pola noise console/pageerror yang tidak berguna untuk debug alur; tambahkan di sini bila perlu. */
export const POLA_ABAIKAN: RegExp[] = [
  /favicon\.ico/i,
  /Download the React DevTools/i,
  /^\[vite\]/i,
  /ResizeObserver loop/i,
]

export const abaikanGalat = (teks: string) => POLA_ABAIKAN.some((r) => r.test(teks))

/** Isi respons/teks dipotong ke `BATAS_ISI`; yang terpotong diberi penanda. */
export function potongIsi(s: string, batas = BATAS_ISI): string {
  return s.length <= batas ? s : `${s.slice(0, batas)}… [terpotong, ${s.length} karakter]`
}

/** Isi respons (objek/teks/null) → teks datar. */
export function isiDariBody(body: unknown): string {
  if (body == null) return ''
  if (typeof body === 'string') return body
  try {
    return JSON.stringify(body) ?? ''
  } catch {
    return String(body)
  }
}

/** Galat dari respons API; null bila status < 400. `path` sudah tanpa /api/v1 (belum dianonimkan). */
export function galatApi(x: {
  method: string
  path: string
  status: number
  isi: string
  waktu?: Date
}): GalatV2 | null {
  if (x.status < 400) return null
  const method = x.method.toUpperCase()
  const path = anonimPath(x.path)
  return {
    sumber: 'api',
    waktu: (x.waktu ?? new Date()).toISOString(),
    judul: `${method} ${path} → ${x.status}`,
    isi: potongIsi(x.isi),
    method,
    path,
    status: x.status,
  }
}

/** console.error; null bila noise. */
export function galatConsole(teks: string, waktu = new Date()): GalatV2 | null {
  if (abaikanGalat(teks)) return null
  const baris = teks.split('\n')[0] ?? teks
  return {
    sumber: 'console',
    waktu: waktu.toISOString(),
    judul: potongIsi(baris, 160),
    isi: potongIsi(teks),
  }
}

/** Exception halaman yang tak tertangkap; null bila noise. */
export function galatPageError(e: { message?: string; stack?: string }, waktu = new Date()) {
  const pesan = e.message ?? String(e)
  if (abaikanGalat(pesan)) return null
  return {
    sumber: 'pageerror',
    waktu: waktu.toISOString(),
    judul: potongIsi(pesan.split('\n')[0] ?? pesan, 160),
    isi: potongIsi(e.stack ?? pesan),
  } satisfies GalatV2
}

const SUMBER: Record<GalatV2['sumber'], string> = {
  api: 'API',
  console: 'console.error',
  pageerror: 'exception halaman',
}

function blokGalat(g: GalatV2, indeks: number): string[] {
  const out = [`${indeks}. [${SUMBER[g.sumber]}] ${g.judul} (${g.waktu})`]
  if (g.isi) out.push('   ```', ...g.isi.split('\n').map((l) => `   ${l}`), '   ```')
  return out
}

/**
 * Blok Markdown siap tempel ke chat: skenario + langkah, run id/path, tiap galat v2, screenshot
 * terakhir dan trace.zip bila ada. `langkahN` (1-berbasis) membatasi ke satu langkah; tanpa itu
 * semua langkah yang punya galat ditambah galat tingkat run.
 */
export function teksGalatUntukChat(run: RunResult, langkahN?: number): string {
  const dir = `runs/${run.run_id}`
  const L: string[] = [`### Galat v2 — ${run.title} (${run.scenario})`]
  L.push(`Run: \`${run.run_id}\` · folder \`${dir}\` · status ${run.status}`)
  if (run.error) L.push(`Galat runner: ${run.error.split('\n')[0]}`)

  const langkah = run.steps.filter((s) => langkahN == null || s.n === langkahN)
  const adaLangkah = langkahN != null && langkah.length > 0
  if (langkahN != null && !adaLangkah) L.push(`Langkah ${langkahN} tidak ditemukan.`)
  let total = 0
  const tulis = (judul: string, daftar: readonly GalatV2[]) => {
    if (!daftar.length) return
    L.push('', `**${judul}**`)
    for (const g of daftar) L.push(...blokGalat(g, ++total))
  }
  if (langkahN == null) tulis('Di luar langkah (siapkan/bersihkan)', run.galat ?? [])
  for (const s of langkah) tulis(`Langkah ${s.n}: ${s.title}`, s.galat ?? [])
  if (total === 0) L.push('', 'Tidak ada galat v2 tercatat.')

  const shot = adaLangkah ? (langkah[0]?.shot ?? run.last_shot) : run.last_shot
  L.push('')
  if (shot) L.push(`Screenshot: \`${dir}/${shot}\``)
  if (run.trace) L.push(`Trace: \`${dir}/${run.trace}\``)
  return L.join('\n')
}
