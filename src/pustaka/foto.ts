// Penyimpanan foto tiruan di dalam browser jalan. Slot lokal tidak punya GCS (`/media/upload`
// menjawab configured:false), sehingga alur yang wajib foto (dokumentasi kelompok, antrean
// unggah REQ-5) tidak bisa diputar. Aksi ini memasang route di konteks browser jalan: unggahan
// disimpan di memori proses runner dan disajikan lagi saat thumbnail dibuka. DB tidak disentuh;
// URL yang tersimpan berbentuk /api/v1/media/uji-lokal/<n>.png dan hanya terbaca di browser jalan.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { BrowserContext, Route } from 'playwright'
import { z } from 'zod'
import { cariLocator } from '../core/sasaran.ts'
import { type Sasaran, SasaranSchema } from '../core/skema.ts'
import { layar } from './types.ts'

type Mode = 'normal' | 'tahan' | 'gagal'
interface Keadaan {
  mode: Mode
  n: number
  media: Map<string, { type: string; body: Buffer }>
  ditahan: (() => Promise<void>)[]
}
const keadaan = new WeakMap<BrowserContext, Keadaan>()

// Dibaca saat dipakai (bukan saat modul dimuat) dan lewat import.meta.url supaya jalan di Bun dan vitest.
const foto = (i: number) =>
  readFileSync(fileURLToPath(new URL(`./aset/foto${(i % 5) + 1}.png`, import.meta.url)))

function bagianFile(raw: Buffer) {
  const text = raw.toString('latin1')
  const head = text.indexOf('name="file"')
  const type = /Content-Type: ([^\r\n]+)/.exec(text.slice(head))?.[1] ?? 'image/png'
  const start = text.indexOf('\r\n\r\n', head) + 4
  const end = text.lastIndexOf('\r\n--')
  return { type, body: raw.subarray(start, end > start ? end : raw.length) }
}

async function pasang(ctx: BrowserContext): Promise<Keadaan> {
  const ada = keadaan.get(ctx)
  if (ada) return ada
  const k: Keadaan = { mode: 'normal', n: 0, media: new Map(), ditahan: [] }
  keadaan.set(ctx, k)
  await ctx.route('**/api/v1/media/upload', async (route: Route) => {
    const { type, body } = bagianFile(route.request().postDataBuffer() ?? Buffer.alloc(0))
    const n = ++k.n
    const ext = type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png'
    const url = `/api/v1/media/uji-lokal/${n}.${ext}`
    k.media.set(url, { type, body })
    const ok = () =>
      route
        .fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ configured: true, url, name: `foto-${n}.${ext}` }),
        })
        .catch(() => {})
    if (k.mode === 'gagal')
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'Uji lokal: unggahan ditolak' } }),
      })
    if (k.mode === 'tahan') {
      k.ditahan.push(ok)
      return
    }
    return ok()
  })
  await ctx.route('**/api/v1/media/uji-lokal/**', (route: Route) => {
    const p = new URL(route.request().url()).pathname
    const m = k.media.get(p.slice(p.indexOf('/api/v1/media/')))
    return m
      ? route.fulfill({ status: 200, contentType: m.type, body: m.body })
      : route.fulfill({ status: 404, body: '' })
  })
  return k
}

export const storageFoto = layar({
  ringkasan:
    'Tiru penyimpanan foto di browser jalan (slot lokal tanpa GCS) dan atur perilaku unggahan: normal (langsung berhasil), tahan (menggantung seperti sinyal lambat), gagal (ditolak server 400), lepas (selesaikan yang ditahan lalu kembali normal).',
  argumen: z
    .object({
      mode: z.enum(['normal', 'tahan', 'gagal', 'lepas']).default('normal'),
    })
    .strict(),
  urai: (a) =>
    ({
      normal: 'Unggahan foto berjalan normal',
      tahan: 'Sinyal lambat: unggahan foto menggantung',
      gagal: 'Server menolak unggahan foto berikutnya',
      lepas: 'Sinyal pulih: unggahan yang tertahan selesai',
    })[a.mode],
  async jalankan(ctx, a) {
    const k = await pasang(ctx.page.context())
    if (a.mode === 'lepas') {
      const tertahan = k.ditahan.splice(0)
      for (const selesai of tertahan) await selesai()
      k.mode = 'normal'
      ctx.log(`${tertahan.length} unggahan dilepas`)
      return
    }
    k.mode = a.mode
  },
})

export const pilihFoto = layar({
  ringkasan:
    'Pilih satu atau beberapa foto contoh lewat pemilih file di dalam sasaran (pasang storage-foto dulu agar unggahannya diterima).',
  argumen: z
    .object({
      dalam: SasaranSchema,
      jumlah: z.number().int().min(1).max(10).default(1),
    })
    .strict(),
  urai: (a) => `Tambah ${a.jumlah} foto`,
  async jalankan(ctx, a) {
    await pasang(ctx.page.context())
    await ctx.lib.controller().gate()
    const input = cariLocator(ctx.page, a.dalam as Sasaran)
      .locator('input[type=file]')
      .first()
    for (let i = 0; i < a.jumlah; i++) {
      await input.setInputFiles({
        name: `foto-${i + 1}.png`,
        mimeType: 'image/png',
        buffer: foto(i),
      })
      await ctx.wait(800)
    }
    await ctx.wait(1500)
  },
})
