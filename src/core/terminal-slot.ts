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
