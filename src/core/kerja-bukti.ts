// Tabel kriteria → bukti halaman kerja: tiap kriteria `verifikasi` kerja.json dipasangkan dengan
// langkah skenario yang `membuktikan` "<KEY>#<nomor>" beserta hasil jalan terakhirnya.
// Modul murni; sumber data (skenario, jalan terakhir) disuntikkan supaya mudah diuji.
import { PUSTAKA } from '../pustaka/index.ts'
import type { Kerja } from './kerja.ts'
import type { StepStatus } from './run-types.ts'
import type { Langkah, Skenario } from './skema.ts'
import { jenisAksi } from './skema.ts'

/** Hasil satu langkah skenario sebagai bukti: ✓ lulus, ◆ tiruan (aksi pengecualian DB), ✗ gagal, ○ belum diputar. */
export type StatusLangkahBukti = 'lulus' | 'tiruan' | 'gagal' | 'belum'
/** Status satu kriteria: gabungan verifikasi + skenario. */
export type StatusKriteria = 'lulus' | 'tiruan' | 'tidak-dibuat' | 'gagal' | 'tanpa-bukti' | 'belum'

export interface BuktiLangkah {
  slug: string
  /** Nomor langkah (1-based). */
  n: number
  judul: string
  status: StatusLangkahBukti
}
export interface BarisBukti {
  no: number
  kriteria: string
  status: StatusKriteria
  /** Hasil verifikasi kerja.json. */
  hasil: string
  bukti: string
  /** Bukti satu baris (≤ 60 char) dari `kerja cek --ringkas`; kosong = panel memotong `bukti`. */
  ringkas: string
  /** Alasan bila status `tidak-dibuat`. */
  alasan: string
  skenario: BuktiLangkah[]
}

/** Langkah memakai aksi pustaka bertanda `pengecualianDb` (pengganti proses yang belum ada di v2). */
export function langkahTiruan(l: Pick<Langkah, 'aksi' | 'capai'>): boolean {
  return [...(l.capai ?? []), ...l.aksi].some((a) => {
    const j = jenisAksi(a)
    return !!PUSTAKA[String((a as Record<string, unknown>)[j])]?.pengecualianDb
  })
}

export interface SumberSkenario {
  slug: string
  skenario: Skenario
  /** Status langkah jalan terakhir (indeks = nomor langkah − 1); null = belum pernah diputar. */
  langkah: (StepStatus | undefined)[] | null
}

const TIDAK_DIBUAT = /^\s*(⊘\s*)?tidak\s+dibuat\b/i

export function buktiKriteria(
  k: Pick<Kerja, 'key' | 'verifikasi'>,
  sumber: SumberSkenario[],
): BarisBukti[] {
  return (k.verifikasi ?? []).map((v, i) => {
    const no = i + 1
    const ref = `${k.key}#${no}`
    const skenario: BuktiLangkah[] = []
    for (const s of sumber)
      s.skenario.langkah.forEach((l, idx) => {
        if (!l.membuktikan?.includes(ref)) return
        const st = s.langkah?.[idx]
        skenario.push({
          slug: s.slug,
          n: idx + 1,
          judul: l.judul,
          status:
            st === 'gagal'
              ? 'gagal'
              : st === 'lulus'
                ? langkahTiruan(l)
                  ? 'tiruan'
                  : 'lulus'
                : 'belum',
        })
      })
    const bukti = v.bukti ?? ''
    let status: StatusKriteria
    if (v.hasil === 'gagal' || skenario.some((x) => x.status === 'gagal')) status = 'gagal'
    else if (v.hasil === 'tidak-dibuat' || TIDAK_DIBUAT.test(bukti)) status = 'tidak-dibuat'
    else if (
      skenario.some((x) => x.status === 'tiruan') &&
      !skenario.some((x) => x.status === 'lulus')
    )
      status = 'tiruan'
    else if (skenario.some((x) => x.status === 'lulus') || (v.hasil === 'lulus' && bukti.trim()))
      status = 'lulus'
    else if (!skenario.length && !bukti.trim()) status = 'tanpa-bukti'
    else status = 'belum'
    return {
      no,
      kriteria: v.kriteria,
      status,
      hasil: v.hasil,
      bukti,
      ringkas: v.buktiRingkas ?? '',
      alasan: v.alasan ?? '',
      skenario,
    }
  })
}
