// Pemeriksaan field `membuktikan` per langkah (docs/SKEMA-SKENARIO.md): KEY harus tertaut di
// `tiket` skenario (peringatan) dan nomor kriteria tidak boleh melebihi `verifikasi` kerja.json (gagal).
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { KERJA_DIR } from './kerja.ts'
import type { Skenario } from './skema.ts'

export interface TemuanMembuktikan {
  jenis: 'gagal' | 'peringatan'
  path: string
  message: string
}

/** Jumlah kriteria `verifikasi` sebuah tiket, atau null bila kerja.json-nya tidak ada. */
export function jumlahKriteria(key: string, dir = KERJA_DIR): number | null {
  const f = path.join(dir, key, 'kerja.json')
  if (!existsSync(f)) return null
  try {
    const v = (JSON.parse(readFileSync(f, 'utf8')) as { verifikasi?: unknown }).verifikasi
    return Array.isArray(v) ? v.length : null
  } catch {
    return null
  }
}

export function periksaMembuktikan(
  s: Pick<Skenario, 'tiket' | 'langkah'>,
  jumlah: (key: string) => number | null = jumlahKriteria,
): TemuanMembuktikan[] {
  const out: TemuanMembuktikan[] = []
  s.langkah.forEach((l, i) => {
    for (const ref of l.membuktikan ?? []) {
      const [key = '', no = ''] = ref.split('#')
      const p = `langkah[${i}].membuktikan`
      if (!s.tiket.includes(key))
        out.push({
          jenis: 'peringatan',
          path: p,
          message: `${ref}: ${key} tidak ada di "tiket" skenario`,
        })
      const n = jumlah(key)
      if (n !== null && Number(no) > n)
        out.push({
          jenis: 'gagal',
          path: p,
          message: `${ref}: nomor kriteria ${no} melebihi ${n} kriteria ${key} di kerja.json`,
        })
    }
  })
  return out
}
