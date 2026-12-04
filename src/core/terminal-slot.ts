// Terminal Claude Code dan chip token/biaya sebuah tiket untuk kolom slot Workspace. Membaca
// transkrip lokal; hasil di-cache menurut (mtime, ukuran) supaya polling panel tidak mengurai ulang.
import { statSync } from 'node:fs'
import type { Kerja } from './kerja.ts'
import {
  bacaHarga,
  barisTerminal,
  biaya,
  type Harga,
  lokasiTranskrip,
  pakaiToken,
  rincianSprint,
  semuaBerkas,
} from './transkrip.ts'

export interface TerminalTiket {
  baris: string[]
  token: number
  usd: number
}

const cache = new Map<string, { sidik: string; nilai: TerminalTiket }>()
let harga: Harga | null = null

/** Total token (masuk + cache + keluar) dari satu pemakaian. */
export const totalToken = (
  p: Record<string, { in: number; cacheTulis: number; cacheBaca: number; out: number }>,
) => Object.values(p).reduce((a, v) => a + v.in + v.cacheTulis + v.cacheBaca + v.out, 0)

/** Terminal sesi tiket (80 baris terakhir) + token/biaya; null bila tiket belum punya transkrip. */
export function terminalTiket(k: Kerja, batas = 80): TerminalTiket | null {
  const l = lokasiTranskrip(k.sesi?.id)
  if (!l) return null
  const berkas = semuaBerkas(l)
  const sidik = berkas
    .map((f) => {
      try {
        const s = statSync(f)
        return `${s.mtimeMs}:${s.size}`
      } catch {
        return '-'
      }
    })
    .join('|')
  const ada = cache.get(k.key)
  if (ada && ada.sidik === sidik) return ada.nilai
  harga ??= bacaHarga()
  const pakai = pakaiToken(berkas)
  const nilai = {
    baris: barisTerminal(l.utama, { batas }),
    token: totalToken(pakai),
    usd: biaya(pakai, harga).usd,
  }
  cache.set(k.key, { sidik, nilai })
  return nilai
}

/** Tanggal lokal "YYYY-MM-DD". */
export const tanggalLokal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

let hariIni: { tanggal: string; at: number; nilai: { token: number; usd: number } } | null = null

/** Token + biaya semua tiket pada hari ini (rentang transkrip); di-cache 60 dtk karena membaca banyak berkas. */
export function pemakaianHariIni(
  kerja: Kerja[],
  sekarang = Date.now(),
): { token: number; usd: number } {
  const tanggal = tanggalLokal(new Date(sekarang))
  if (hariIni && hariIni.tanggal === tanggal && sekarang - hariIni.at < 60_000) return hariIni.nilai
  harga ??= bacaHarga()
  const r = rincianSprint(tanggal, tanggal, kerja)
  const nilai = { token: totalToken(r.total), usd: biaya(r.total, harga).usd }
  hariIni = { tanggal, at: sekarang, nilai }
  return nilai
}
