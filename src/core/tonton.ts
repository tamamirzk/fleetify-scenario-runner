// Data baca-saja untuk halaman Skenario panel (galeri, tonton, alur modul): ringkasan per langkah
// dari jalan terakhir yang bermakna dan kriteria tiket dari kerja/<KEY>/kerja.json.
// Penyusun (statusLangkah, pilihThumb, ringkasJalan, kunciTiket) murni dan diuji Vitest.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { jalanPutusan, langkahTiruan } from './hasil.ts'
import { KERJA_DIR } from './kerja.ts'
import type { RunResult, StepResult } from './run-types.ts'
import type { Skenario } from './skema.ts'

export type StatusLangkah = 'lulus' | 'gagal' | 'tiruan' | 'belum'

/** Warna bilah chapter: tiruan = lulus tetapi lewat aksi pengecualian DB; selain lulus/gagal = belum. */
export function statusLangkah(
  langkah: Pick<StepResult, 'status'> | undefined,
  tiruan: boolean,
): StatusLangkah {
  if (!langkah) return 'belum'
  if (langkah.status === 'gagal') return 'gagal'
  if (langkah.status === 'lulus') return tiruan ? 'tiruan' : 'lulus'
  return 'belum'
}

/** Screenshot kunci: langkah gagal pertama; kalau tidak ada, langkah terakhir yang punya screenshot. */
export function pilihThumb(steps: Pick<StepResult, 'status' | 'shot'>[]): string | null {
  const gagal = steps.find((s) => s.status === 'gagal' && s.shot)
  if (gagal) return gagal.shot
  for (let i = steps.length - 1; i >= 0; i--) if (steps[i]?.shot) return steps[i]?.shot ?? null
  return null
}

export interface LangkahRingkas {
  n: number
  id: string
  judul: string
  status: StatusLangkah
  tiruan: boolean
  membuktikan: string[]
  shot: string | null
}

export interface JalanRingkas {
  run_id: string | null
  thumb: string | null
  langkah: LangkahRingkas[]
}

/** Kerangka dari skenario (selalu lengkap), diisi status dari jalan bila ada. */
export function ringkasJalan(
  s: Skenario | null | undefined,
  run: Pick<RunResult, 'run_id' | 'steps'> | null,
): JalanRingkas {
  if (!s) return { run_id: run?.run_id ?? null, thumb: null, langkah: [] }
  const tiruan = langkahTiruan(s)
  const langkah = s.langkah.map((l, i): LangkahRingkas => {
    const r = run?.steps.find((x) => x.n === i + 1)
    return {
      n: i + 1,
      id: l.id,
      judul: l.judul,
      status: statusLangkah(r, !!tiruan[i]),
      tiruan: !!tiruan[i],
      membuktikan: l.membuktikan ?? [],
      shot: r?.shot ?? null,
    }
  })
  return { run_id: run?.run_id ?? null, thumb: run ? pilihThumb(run.steps) : null, langkah }
}

export function ringkasSkenario(slug: string, s: Skenario | null | undefined): JalanRingkas {
  return ringkasJalan(s, jalanPutusan(slug))
}

/** Kunci tiket unik (urut) dari `tiket` dan `membuktikan` (`FMS-266#3` → FMS-266). */
export function kunciTiket(s: Pick<Skenario, 'tiket' | 'langkah'> | null | undefined): string[] {
  if (!s) return []
  const k = new Set(s.tiket)
  for (const l of s.langkah) for (const m of l.membuktikan ?? []) k.add(m.split('#')[0] ?? '')
  k.delete('')
  return [...k].sort()
}

export interface InfoTiket {
  key: string
  /** false = kerja/<KEY>/kerja.json tidak ada (kriteria tak diketahui). */
  ada_kerja: boolean
  judul: string | null
  url: string | null
  tahap: string | null
  branch: string | null
  kriteria: { no: number; kriteria: string; hasil: string | null }[]
}

/** Info tiket dari kerja.json; tidak melempar bila berkas hilang/rusak. */
export function infoTiket(key: string, dir = KERJA_DIR): InfoTiket {
  const kosong: InfoTiket = {
    key,
    ada_kerja: false,
    judul: null,
    url: null,
    tahap: null,
    branch: null,
    kriteria: [],
  }
  if (!/^[A-Z]+-\d+$/.test(key)) return kosong
  const f = path.join(dir, key, 'kerja.json')
  if (!existsSync(f)) return kosong
  try {
    const k = JSON.parse(readFileSync(f, 'utf8')) as {
      judul?: string
      url?: string
      tahap?: string
      branch?: string | null
      verifikasi?: { kriteria: string; hasil?: string }[]
    }
    return {
      key,
      ada_kerja: true,
      judul: k.judul ?? null,
      url: k.url ?? null,
      tahap: k.tahap ?? null,
      branch: k.branch ?? null,
      kriteria: (k.verifikasi ?? []).map((v, i) => ({
        no: i + 1,
        kriteria: v.kriteria,
        hasil: v.hasil ?? null,
      })),
    }
  } catch {
    return kosong
  }
}
