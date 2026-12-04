// Monitor perangkat ala Activity Monitor untuk halaman Workspace (docs/EVALUASI-SPRINT-2026-12.md E3).
// Server mengambil sampel tiap ±3 detik ke buffer cincin di memori (60 titik terakhir); panel hanya
// membaca. Parser murni di atas (bisa dites dengan teks contoh); pengambil macOS di bawah.
import { execFile, spawnSync } from 'node:child_process'
import os from 'node:os'
import { promisify } from 'node:util'
import { bacaProses, kelompokkan } from './komputer.ts'

const jalanAsinkron = promisify(execFile)

export const TITIK_MAKS = 60
export const JEDA_SAMPEL_MS = 3000

// ── Parser murni ───────────────────────────────────────────────────────────

export interface MemoriVm {
  /** Terpakai ala Activity Monitor: anonim (app) + wired + terkompresi. */
  terpakaiBytes: number
  wiredBytes: number
  terkompresiBytes: number
  fileBytes: number
}

/** Keluaran `vm_stat`: ukuran halaman di baris pertama, lalu "Nama: jumlah." per baris. */
export function parseVmStat(teks: string): MemoriVm | null {
  const ukuran = /page size of (\d+) bytes/.exec(teks)?.[1]
  if (!ukuran) return null
  const halaman = (nama: string) => {
    const m = new RegExp(`^${nama}:\\s+(\\d+)`, 'm').exec(teks)
    return m ? Number(m[1]) * Number(ukuran) : 0
  }
  const anon = halaman('Anonymous pages')
  const wired = halaman('Pages wired down')
  const kompres = halaman('Pages occupied by compressor')
  return {
    terpakaiBytes: anon + wired + kompres,
    wiredBytes: wired,
    terkompresiBytes: kompres,
    fileBytes: halaman('File-backed pages'),
  }
}

export interface DiskDf {
  totalGiB: number
  terpakaiGiB: number
  sisaGiB: number
}

/** Keluaran `df -k <path>`: baris data terakhir; total = terpakai + tersedia (APFS berbagi kontainer). */
export function parseDf(teks: string): DiskDf | null {
  const baris = teks
    .trim()
    .split('\n')
    .filter((l) => l.trim())
  if (baris.length < 2) return null
  const kolom = (baris[baris.length - 1] ?? '').trim().split(/\s+/)
  // Nama volume bisa berisi spasi: angka dihitung dari ujung (…, 1K-blocks, Used, Available, Capacity, …).
  const idx = kolom.findIndex((c) => /^\d+%$/.test(c))
  if (idx < 3) return null
  const terpakai = Number(kolom[idx - 2])
  const sisa = Number(kolom[idx - 1])
  if (!Number.isFinite(terpakai) || !Number.isFinite(sisa)) return null
  const GiB = 1024 * 1024
  return { totalGiB: (terpakai + sisa) / GiB, terpakaiGiB: terpakai / GiB, sisaGiB: sisa / GiB }
}

/** Baris "CPU usage: 8.3% user, 5.1% sys, 86.6% idle" dari `top -l`. */
export function parseCpuTop(teks: string): { pengguna: number; sistem: number } | null {
  const baris = teks.split('\n').filter((l) => l.includes('CPU usage'))
  const m = /([\d.]+)% user, ([\d.]+)% sys/.exec(baris[baris.length - 1] ?? '')
  return m ? { pengguna: Number(m[1]), sistem: Number(m[2]) } : null
}

/** `sysctl -n vm.swapusage`: "total = 2048.00M  used = 1234.00M  free = …". Hasil dalam GiB. */
export function parseSwap(teks: string): { totalGiB: number; terpakaiGiB: number } | null {
  const ambil = (k: string) => {
    const m = new RegExp(`${k} = ([\\d.]+)([MGK])`).exec(teks)
    if (!m) return null
    const f = m[2] === 'G' ? 1 : m[2] === 'M' ? 1 / 1024 : 1 / 1024 ** 2
    return Number(m[1]) * f
  }
  const total = ambil('total')
  const terpakai = ambil('used')
  return total == null || terpakai == null ? null : { totalGiB: total, terpakaiGiB: terpakai }
}

// ── Buffer cincin ──────────────────────────────────────────────────────────

export interface Sampel {
  at: number
  cpu: { pengguna: number; sistem: number; core: number; beban: number }
  memori: {
    /** Tekanan 0–100 (100 − persen bebas dari kernel). */
    tekananPersen: number | null
    terpakaiGiB: number
    totalGiB: number
    swapGiB: number
    terkompresiGiB: number
  }
  /** Memori (MB) proses bun/vite/node di tiap worktree slot, kunci = nomor slot. */
  slot: Record<string, number>
  disk: { sisaGiB: number; totalGiB: number }
}

/** Buffer cincin: menyimpan `n` elemen terakhir, terlama dulu. */
export class Cincin<T> {
  private isi: T[] = []
  constructor(readonly n = TITIK_MAKS) {}
  tambah(x: T) {
    this.isi.push(x)
    if (this.isi.length > this.n) this.isi.splice(0, this.isi.length - this.n)
  }
  daftar(): T[] {
    return [...this.isi]
  }
}

// ── Pengambil data macOS ───────────────────────────────────────────────────

const sh = (cmd: string, args: string[]) =>
  spawnSync(cmd, args, { encoding: 'utf8', timeout: 4000 }).stdout ?? ''

/** CPU rata-rata 1 detik (sampel kedua `top`: sampel pertama = rata-rata sejak boot). */
async function bacaCpu() {
  try {
    const { stdout } = await jalanAsinkron('top', ['-l', '2', '-n', '0', '-s', '1'], {
      timeout: 6000,
    })
    return parseCpuTop(stdout)
  } catch {
    return null
  }
}

const GiB = 1024 ** 3

/** Satu sampel penuh. `slot` = daftar [nomor, worktree] untuk menghitung memori per slot. */
export async function ambilSampel(slot: [number, string][]): Promise<Sampel> {
  const cpu = await bacaCpu()
  const vm = parseVmStat(sh('vm_stat', []))
  const swap = parseSwap(sh('sysctl', ['-n', 'vm.swapusage']))
  const bebas = Number(sh('sysctl', ['-n', 'kern.memorystatus_level']).trim())
  const disk = parseDf(sh('df', ['-k', os.homedir()]))
  const kel = kelompokkan(
    bacaProses(),
    slot.map(([n, w]) => [String(n), w]),
  )
  const perSlot: Record<string, number> = {}
  for (const [n] of slot) perSlot[String(n)] = kel.find((x) => x.nama === String(n))?.mb ?? 0
  return {
    at: Date.now(),
    cpu: {
      pengguna: cpu?.pengguna ?? 0,
      sistem: cpu?.sistem ?? 0,
      core: os.cpus().length,
      beban: os.loadavg()[0] ?? 0,
    },
    memori: {
      tekananPersen: Number.isFinite(bebas) && bebas > 0 ? 100 - bebas : null,
      terpakaiGiB: (vm?.terpakaiBytes ?? 0) / GiB,
      totalGiB: os.totalmem() / GiB,
      swapGiB: swap?.terpakaiGiB ?? 0,
      terkompresiGiB: (vm?.terkompresiBytes ?? 0) / GiB,
    },
    slot: perSlot,
    disk: { sisaGiB: disk?.sisaGiB ?? 0, totalGiB: disk?.totalGiB ?? 0 },
  }
}

const buffer = new Cincin<Sampel>()
let pewaktu: ReturnType<typeof setTimeout> | null = null

/** Mulai mengambil sampel berulang (satu pengambilan selesai dulu baru dijadwalkan lagi). */
export function mulaiMonitor(slot: () => [number, string][]) {
  if (pewaktu) return
  const putar = async () => {
    try {
      buffer.tambah(await ambilSampel(slot()))
    } catch (e) {
      console.error('monitor:', (e as Error).message)
    }
    pewaktu = setTimeout(putar, JEDA_SAMPEL_MS)
    pewaktu.unref?.()
  }
  pewaktu = setTimeout(putar, 0)
}

/** Sampel terkumpul (baca-saja) untuk GET /api/monitor. */
export const bacaMonitor = () => ({
  jedaMs: JEDA_SAMPEL_MS,
  maks: TITIK_MAKS,
  sampel: buffer.daftar(),
})
