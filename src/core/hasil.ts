// Status hasil per skenario (lulus | gagal | basi | belum), terpisah dari status penulisan
// (draf/siap). Diturunkan dari jalan terakhir yang bermakna di runs/ dan, untuk "basi", dari
// commit baru di origin/development repo v2. Fungsi inti murni; git hanya di `hitungCommitBaru`.
import { spawnSync } from 'node:child_process'
import { PUSTAKA } from '../pustaka/index.ts'
import { config } from './config.ts'
import { listRuns, readRun } from './history.ts'
import type { RunResult } from './run-types.ts'
import type { Skenario } from './skema.ts'
import { jenisAksi } from './skema.ts'

export type StatusHasil = 'lulus' | 'gagal' | 'basi' | 'belum'

export interface Hasil {
  status: StatusHasil
  alasan: string | null
  run_id: string | null
  waktu: string | null
  /** Langkah yang memakai aksi pengecualian DB (pengganti proses yang belum ada di v2). */
  tiruan: number
}

type JalanMini = Pick<RunResult, 'run_id' | 'status' | 'ended_at' | 'error' | 'steps'>

/** Alasan gagal: `error` jalan, kalau kosong galat langkah gagal pertama. Tak ada → null (tidak ditebak). */
export function alasanGagal(r: Pick<RunResult, 'error' | 'steps'>): string | null {
  if (r.error) return r.error
  const l = r.steps.find((s) => s.status === 'gagal')
  if (!l) return null
  return l.error ? `Langkah ${l.n} (${l.id}): ${l.error}` : `Langkah ${l.n} (${l.id}) gagal`
}

/** Per langkah: true bila memuat aksi pustaka bertanda `pengecualianDb` (di capai atau aksi). */
export function langkahTiruan(s: Skenario | null | undefined): boolean[] {
  if (!s) return []
  return s.langkah.map((l) =>
    [...(l.capai ?? []), ...l.aksi].some((a) => {
      const j = jenisAksi(a)
      return !!PUSTAKA[String((a as Record<string, unknown>)[j])]?.pengecualianDb
    }),
  )
}

/** Jumlah langkah yang memuat aksi pustaka bertanda `pengecualianDb`. */
export const hitungTiruan = (s: Skenario | null | undefined): number =>
  langkahTiruan(s).filter(Boolean).length

/** Susun hasil dari jalan terakhir. `commitBaru` null = tak diketahui (repo v2 tak ada) → tetap lulus. */
export function susunHasil(
  jalan: JalanMini | null,
  commitBaru: number | null,
  tiruan: number,
): Hasil {
  if (!jalan) return { status: 'belum', alasan: null, run_id: null, waktu: null, tiruan }
  const dasar = { run_id: jalan.run_id, waktu: jalan.ended_at, tiruan }
  if (jalan.status === 'gagal') return { ...dasar, status: 'gagal', alasan: alasanGagal(jalan) }
  if (commitBaru && commitBaru > 0)
    return {
      ...dasar,
      status: 'basi',
      alasan: `${commitBaru} commit baru di development sejak run`,
    }
  return { ...dasar, status: 'lulus', alasan: null }
}

const CACHE_MS = 60_000
const cache = new Map<string, { at: number; n: number | null }>()

/** Commit di origin/development yang lebih baru dari `sejak`; null bila repo/ref tak ada. Cache ±60 dtk. */
export function hitungCommitBaru(
  sejak: string,
  repo = config.v2RepoDir,
  sekarang = Date.now(),
  jalankan: typeof gitHitung = gitHitung,
): number | null {
  const kunci = `${repo}|${sejak}`
  const c = cache.get(kunci)
  if (c && sekarang - c.at < CACHE_MS) return c.n
  const n = jalankan(repo, sejak)
  cache.set(kunci, { at: sekarang, n })
  return n
}

export function kosongkanCacheHasil() {
  cache.clear()
}

function gitHitung(repo: string, sejak: string): number | null {
  try {
    const r = spawnSync(
      'git',
      ['-C', repo, 'rev-list', '--count', `--after=${sejak}`, 'origin/development'],
      {
        encoding: 'utf8',
        timeout: 5000,
      },
    )
    if (r.status !== 0) return null
    const n = Number.parseInt(r.stdout.trim(), 10)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

/** Jalan terakhir yang menghasilkan putusan (selesai/gagal); dihentikan dan dibatalkan diabaikan. */
export function jalanPutusan(slug: string): JalanMini | null {
  try {
    const l = listRuns(slug).find((r) => r.status === 'selesai' || r.status === 'gagal')
    return l ? readRun(l.run_id) : null
  } catch {
    return null
  }
}

export function hasilSkenario(slug: string, s: Skenario | null | undefined): Hasil {
  const jalan = jalanPutusan(slug)
  const commit =
    jalan?.status === 'selesai' && jalan.ended_at ? hitungCommitBaru(jalan.ended_at) : null
  return susunHasil(jalan, commit, hitungTiruan(s))
}
