// Transkrip sesi Claude Code per tiket: lokasi berkas, pemakaian token per model, biaya (USD) dari
// harga di config/harga-model.json, pemotongan per tahap, dan tampilan baris ala terminal.
// Hanya membaca ~/.claude/projects secara lokal; isi transkrip tidak dikirim ke mana pun.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from './config.ts'
import { daftarKerja, type Kerja, type Tahap } from './kerja.ts'

// ── Lokasi ─────────────────────────────────────────────────────────────────

/** Folder transkrip Claude Code; RUNNER_CLAUDE_DIR hanya untuk tes. */
const dirProyek = () =>
  process.env.RUNNER_CLAUDE_DIR ?? path.join(os.homedir(), '.claude', 'projects')

/** Claude Code menyandikan cwd jadi nama folder: '/' dan '.' diganti '-'. */
export const sandiCwd = (cwd: string) => cwd.replace(/[/.]/g, '-')

export interface LokasiTranskrip {
  utama: string
  /** Berkas subagent (<id>/subagents/*.jsonl); kosong bila tidak ada. */
  subagent: string[]
}

/**
 * Cari transkrip sesi. Folder cwd repo ini dicoba dulu; bila tak ada (mis. dijalankan dari worktree
 * yang cwd-nya beda dengan checkout utama) dicari di semua folder proyek.
 */
export function lokasiTranskrip(id: string | undefined | null): LokasiTranskrip | null {
  const dir = dirProyek()
  if (!id || !/^[0-9a-f-]{36}$/.test(id) || !existsSync(dir)) return null
  const kandidat = [sandiCwd(ROOT), ...readdirSync(dir)]
  for (const d of kandidat) {
    const utama = path.join(dir, d, `${id}.jsonl`)
    if (!existsSync(utama)) continue
    const sub = path.join(dir, d, id, 'subagents')
    const subagent = existsSync(sub)
      ? readdirSync(sub)
          .filter((f) => f.endsWith('.jsonl'))
          .sort()
          .map((f) => path.join(sub, f))
      : []
    return { utama, subagent }
  }
  return null
}

export const semuaBerkas = (l: LokasiTranskrip) => [l.utama, ...l.subagent]

// ── Token ──────────────────────────────────────────────────────────────────

export interface PakaiModel {
  in: number
  cacheTulis: number
  cacheBaca: number
  out: number
}
/** Pemakaian per nama model (apa adanya dari transkrip, mis. "claude-opus-5-5"). */
export type Pakai = Record<string, PakaiModel>

export interface Pesan {
  /** Epoch ms; NaN bila timestamp tak terbaca. */
  waktu: number
  model: string
  usage: PakaiModel
}

const kosong = (): PakaiModel => ({ in: 0, cacheTulis: 0, cacheBaca: 0, out: 0 })

/** Pesan AI berusage dari satu berkas; message.id yang sama (blok-blok satu balasan) dihitung sekali. */
export function bacaPesan(berkas: string): Pesan[] {
  if (!existsSync(berkas)) return []
  const sudah = new Set<string>()
  const out: Pesan[] = []
  for (const baris of readFileSync(berkas, 'utf8').split('\n')) {
    if (!baris.includes('"usage"')) continue
    let e: {
      type?: string
      timestamp?: string
      message?: { id?: string; model?: string; usage?: Record<string, number> }
    }
    try {
      e = JSON.parse(baris)
    } catch {
      continue
    }
    const u = e.message?.usage
    if (e.type !== 'assistant' || !u) continue
    const id = e.message?.id
    if (id) {
      if (sudah.has(id)) continue
      sudah.add(id)
    }
    out.push({
      waktu: Date.parse(e.timestamp ?? ''),
      model: e.message?.model ?? '?',
      usage: {
        in: u.input_tokens ?? 0,
        cacheTulis: u.cache_creation_input_tokens ?? 0,
        cacheBaca: u.cache_read_input_tokens ?? 0,
        out: u.output_tokens ?? 0,
      },
    })
  }
  return out
}

/** Jumlahkan pesan ber-timestamp di [dari, sampai); batas kosong = tak dibatasi. */
export function jumlahkan(pesan: Pesan[], dari?: number, sampai?: number): Pakai {
  const p: Pakai = {}
  for (const m of pesan) {
    if (dari !== undefined && !(m.waktu >= dari)) continue
    if (sampai !== undefined && !(m.waktu < sampai)) continue
    if (m.model === '<synthetic>') continue
    const x = p[m.model] ?? kosong()
    p[m.model] = x
    x.in += m.usage.in
    x.cacheTulis += m.usage.cacheTulis
    x.cacheBaca += m.usage.cacheBaca
    x.out += m.usage.out
  }
  return p
}

/** Token per model per jenis dari beberapa berkas; dedupe message.id per berkas. */
export function pakaiToken(berkas: string[], opsi: { dari?: number; sampai?: number } = {}): Pakai {
  return jumlahkan(berkas.flatMap(bacaPesan), opsi.dari, opsi.sampai)
}

export function gabungPakai(...daftar: Pakai[]): Pakai {
  const p: Pakai = {}
  for (const d of daftar)
    for (const [model, v] of Object.entries(d)) {
      const x = p[model] ?? kosong()
      p[model] = x
      x.in += v.in
      x.cacheTulis += v.cacheTulis
      x.cacheBaca += v.cacheBaca
      x.out += v.out
    }
  return p
}

// ── Biaya ──────────────────────────────────────────────────────────────────

export interface HargaModel {
  /** USD per juta token. */
  input: number
  output: number
  cacheBaca: number
}
export type Harga = Record<string, HargaModel>

/** Harga dari config/harga-model.json (kunci berawalan "_" diabaikan). */
export function bacaHarga(file = path.join(ROOT, 'config', 'harga-model.json')): Harga {
  const mentah = JSON.parse(readFileSync(file, 'utf8')) as Record<string, HargaModel>
  return Object.fromEntries(Object.entries(mentah).filter(([k]) => !k.startsWith('_')))
}

/** "claude-opus-5-5-20261101" → "opus-5-5". */
export const kunciModel = (m: string) => m.replace(/^claude-/, '').replace(/-\d{8}$/, '')

export interface Biaya {
  usd: number
  perModel: Record<string, number>
  /** Model yang tak ada di tabel harga (dihitung 0). */
  tidakDikenal: string[]
}

/** Biaya USD; cache tulis = 2x harga input. Model tak dikenal dihitung 0 dan dilaporkan. */
export function biaya(pakai: Pakai, harga: Harga): Biaya {
  const out: Biaya = { usd: 0, perModel: {}, tidakDikenal: [] }
  for (const [model, v] of Object.entries(pakai)) {
    const h = harga[kunciModel(model)]
    if (!h) {
      out.perModel[model] = 0
      out.tidakDikenal.push(model)
      continue
    }
    const usd =
      (v.in * h.input + v.cacheTulis * h.input * 2 + v.cacheBaca * h.cacheBaca + v.out * h.output) /
      1_000_000
    out.perModel[model] = usd
    out.usd += usd
  }
  return out
}

// ── Per tahap ──────────────────────────────────────────────────────────────

export interface BagianBiaya {
  label: string
  pakai: Pakai
}
export interface RincianTiket {
  key: string
  /** 'tahap' bila riwayat andal; 'hari' bila tidak (alasan di `catatan`). */
  potong: 'tahap' | 'hari'
  catatan?: string
  total: Pakai
  bagian: BagianBiaya[]
}

/**
 * Rentang tiap tahap dari riwayat: [at_i, at_i+1). Penanda dianggap andal bila ada >= 2 entri ber-
 * timestamp valid dengan >= 2 tahap berbeda; selain itu tidak ada dasar memotong per tahap.
 */
export function rentangTahap(
  riwayat: { at: string; tahap: Tahap }[],
  akhir = Number.POSITIVE_INFINITY,
): { tahap: Tahap; dari: number; sampai: number }[] | null {
  const urut = riwayat
    .map((r) => ({ tahap: r.tahap, dari: Date.parse(r.at) }))
    .filter((r) => !Number.isNaN(r.dari))
    .sort((a, b) => a.dari - b.dari)
  if (urut.length < 2 || new Set(urut.map((r) => r.tahap)).size < 2) return null
  return urut.map((r, i) => ({
    tahap: r.tahap,
    dari: r.dari,
    sampai: i + 1 < urut.length ? (urut[i + 1] as { dari: number }).dari : akhir,
  }))
}

const hariLokal = (ms: number) => {
  const d = new Date(ms)
  const dua = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`
}

/** Potong pesan per tahap (bila penanda andal) atau per hari (bila tidak). */
export function potongPesan(
  key: string,
  pesan: Pesan[],
  riwayat: { at: string; tahap: Tahap }[],
  labelTahap: (t: Tahap) => string = (t) => t,
): RincianTiket {
  const total = jumlahkan(pesan)
  const rentang = rentangTahap(riwayat)
  if (!rentang) {
    const hari = [...new Set(pesan.filter((m) => !Number.isNaN(m.waktu)).map((m) => m.waktu))]
      .map(hariLokal)
      .filter((h, i, a) => a.indexOf(h) === i)
      .sort()
    return {
      key,
      potong: 'hari',
      catatan: 'riwayat tahap tidak cukup andal (kurang dari 2 tahap berbeda); dipotong per hari',
      total,
      bagian: hari.map((h) => ({
        label: h,
        pakai: jumlahkan(pesan.filter((m) => !Number.isNaN(m.waktu) && hariLokal(m.waktu) === h)),
      })),
    }
  }
  const bagian: BagianBiaya[] = []
  const awal = (rentang[0] as { dari: number }).dari
  const sebelum = jumlahkan(pesan, Number.NEGATIVE_INFINITY, awal)
  if (Object.keys(sebelum).length) bagian.push({ label: 'sebelum tiket diambil', pakai: sebelum })
  const urutTahap: Tahap[] = []
  for (const r of rentang) if (!urutTahap.includes(r.tahap)) urutTahap.push(r.tahap)
  for (const t of urutTahap) {
    const pakai = gabungPakai(
      ...rentang.filter((r) => r.tahap === t).map((r) => jumlahkan(pesan, r.dari, r.sampai)),
    )
    bagian.push({ label: labelTahap(t), pakai })
  }
  return { key, potong: 'tahap', total, bagian }
}

/** Rincian tiket dari kerja.json + transkripnya; null bila tiket belum punya sesi/transkrip. */
export function rincianTiket(k: Kerja, labelTahap?: (t: Tahap) => string): RincianTiket | null {
  const l = lokasiTranskrip(k.sesi?.id)
  if (!l) return null
  const pesan = semuaBerkas(l).flatMap(bacaPesan)
  return potongPesan(k.key, pesan, k.riwayat, labelTahap)
}

// ── Sprint ─────────────────────────────────────────────────────────────────

/** Tanggal "YYYY-MM-DD" (waktu lokal) → rentang [00:00 dari, 00:00 sampai+1 hari). */
export function rentangHari(dari: string, sampai: string): { dari: number; sampai: number } {
  const cocok = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
  if (!cocok(dari) || !cocok(sampai)) throw new Error('Tanggal harus YYYY-MM-DD')
  const [y1, m1, d1] = dari.split('-').map(Number) as [number, number, number]
  const [y2, m2, d2] = sampai.split('-').map(Number) as [number, number, number]
  const a = new Date(y1, m1 - 1, d1).getTime()
  const b = new Date(y2, m2 - 1, d2 + 1).getTime()
  if (b <= a) throw new Error('Tanggal sampai tidak boleh sebelum dari')
  return { dari: a, sampai: b }
}

export interface RincianSprint {
  dari: string
  sampai: string
  tiket: { key: string; pakai: Pakai }[]
  tanpaSesi: string[]
  total: Pakai
}

/** Jumlah pemakaian semua tiket yang transkripnya punya pesan pada rentang tanggal. */
export function rincianSprint(
  dari: string,
  sampai: string,
  daftar: Kerja[] = daftarKerja(),
): RincianSprint {
  const r = rentangHari(dari, sampai)
  const out: RincianSprint = { dari, sampai, tiket: [], tanpaSesi: [], total: {} }
  for (const k of daftar) {
    const l = lokasiTranskrip(k.sesi?.id)
    if (!l) {
      out.tanpaSesi.push(k.key)
      continue
    }
    const pakai = pakaiToken(semuaBerkas(l), r)
    if (Object.keys(pakai).length) out.tiket.push({ key: k.key, pakai })
  }
  out.total = gabungPakai(...out.tiket.map((t) => t.pakai))
  return out
}

export interface RingkasSprint {
  dari: string
  sampai: string
  totalUsd: number
  /** Per tiket, USD terbesar dulu. */
  tiket: { key: string; usd: number }[]
  tanpaSesi: number
  tidakDikenal: string[]
}

/** RincianSprint → ringkasan untuk panel: total USD + urutan tiket termahal. */
export function ringkasBiayaSprint(r: RincianSprint, harga: Harga): RingkasSprint {
  const total = biaya(r.total, harga)
  return {
    dari: r.dari,
    sampai: r.sampai,
    totalUsd: total.usd,
    tiket: r.tiket
      .map((t) => ({ key: t.key, usd: biaya(t.pakai, harga).usd }))
      .sort((a, b) => b.usd - a.usd),
    tanpaSesi: r.tanpaSesi.length,
    tidakDikenal: total.tidakDikenal,
  }
}

// ── Tampilan CLI ───────────────────────────────────────────────────────────

const ribu = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : `${(n / 1000).toFixed(1)}k`
export const usd = (n: number) => `$${n.toFixed(2)}`

/** Tabel token + USD per model untuk satu `Pakai`, dengan peringatan model tak dikenal. */
export function barisPakai(pakai: Pakai, harga: Harga, indent = '  '): string[] {
  const b = biaya(pakai, harga)
  const baris = Object.entries(pakai)
    .sort(([, x], [, y]) => y.out + y.in - (x.out + x.in))
    .map(
      ([m, v]) =>
        `${indent}${m.padEnd(22)} in ${ribu(v.in).padStart(8)} · cache tulis ${ribu(v.cacheTulis).padStart(8)} · cache baca ${ribu(v.cacheBaca).padStart(8)} · out ${ribu(v.out).padStart(8)} · ${usd(b.perModel[m] ?? 0).padStart(8)}`,
    )
  baris.push(`${indent}${'jumlah'.padEnd(22)} ${' '.repeat(63)}${usd(b.usd).padStart(10)}`)
  if (b.tidakDikenal.length)
    baris.push(
      `${indent}! model tanpa harga (dihitung 0): ${b.tidakDikenal.join(', ')} — tambahkan di config/harga-model.json`,
    )
  return baris
}

export function teksBiayaTiket(r: RincianTiket, harga: Harga): string[] {
  const out = [`${r.key} · biaya sesi Claude (utama + subagent)`, ...barisPakai(r.total, harga)]
  out.push(r.potong === 'tahap' ? 'Per tahap:' : `Per hari (${r.catatan}):`)
  for (const b of r.bagian) {
    const bi = biaya(b.pakai, harga)
    const tok = Object.values(b.pakai).reduce(
      (a, v) => a + v.in + v.cacheTulis + v.cacheBaca + v.out,
      0,
    )
    out.push(`  ${b.label.padEnd(20)} ${usd(bi.usd).padStart(9)} · ${ribu(tok)} token`)
  }
  return out
}

export function teksBiayaSprint(r: RincianSprint, harga: Harga): string[] {
  const out = [`Sprint ${r.dari} .. ${r.sampai} · ${r.tiket.length} tiket berpemakaian`]
  for (const t of r.tiket.sort((a, b) => biaya(b.pakai, harga).usd - biaya(a.pakai, harga).usd))
    out.push(`  ${t.key.padEnd(9)} ${usd(biaya(t.pakai, harga).usd).padStart(9)}`)
  out.push('Per model:', ...barisPakai(r.total, harga))
  if (r.tanpaSesi.length) out.push(`Tanpa transkrip (dilewati): ${r.tanpaSesi.join(', ')}`)
  return out
}

// ── Baris ala terminal ─────────────────────────────────────────────────────

const potong = (s: string, maks: number) => {
  const satu = s.replace(/\s+$/, '')
  return satu.length > maks ? `${satu.slice(0, maks - 1)}…` : satu
}

const MAKS_BARIS = 160

function ringkasAlat(nama: string, input: Record<string, unknown>): string {
  const s = (k: string) => (typeof input[k] === 'string' ? (input[k] as string) : '')
  switch (nama) {
    case 'Bash':
      return `Bash(${s('command').split('\n')[0]})`
    case 'Read':
      return `Read(${s('file_path')})`
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return `Update(${s('file_path') || s('notebook_path')})`
    case 'Write':
      return `Write(${s('file_path')})`
    case 'Grep':
      return `Search(${s('pattern')})`
    case 'Glob':
      return `Search(${s('pattern')})`
    default: {
      const arg = s('command') || s('file_path') || s('pattern') || s('query') || s('description')
      return `${nama}(${arg.split('\n')[0]})`
    }
  }
}

const barisPertama = (v: unknown): string => {
  const teks =
    typeof v === 'string'
      ? v
      : Array.isArray(v)
        ? v
            .map((b) =>
              b && typeof b === 'object' && 'text' in b
                ? String((b as { text: unknown }).text)
                : '',
            )
            .join('\n')
        : ''
  return teks.split('\n').find((l) => l.trim()) ?? ''
}

/** Teks pengguna yang bukan ketikan manusia (pengingat sistem, notifikasi latar) dilewati. */
const bukanManusia = (t: string) =>
  /^\s*<(system-reminder|local-command|command-stdout)/.test(t) ||
  t.includes('[SYSTEM NOTIFICATION')

function teksPengguna(t: string): string | null {
  const nama = /<command-name>([^<]*)<\/command-name>/.exec(t)?.[1]
  if (nama) {
    const arg = /<command-args>([^<]*)<\/command-args>/.exec(t)?.[1]?.trim()
    return arg ? `${nama} ${arg}` : nama
  }
  if (bukanManusia(t) || t.startsWith('Base directory for this skill')) return null
  return t
}

/**
 * Buang markup markdown mentah dari satu baris teks: **tebal**, `kode`, [tautan](url), awalan
 * heading `#`. Pagar kode (```) tidak berisi teks sehingga jadi string kosong.
 */
export function bersihkanMarkdown(t: string): string {
  if (/^\s*(```|~~~)/.test(t)) return ''
  return t
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/\[([^\]]+)\]\((?:[^)]*)\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*|`/g, '')
}

/**
 * Ambil ekor `batas` baris tanpa memotong satu blok (satu pesan/hasil beberapa baris): blok dimasukkan
 * utuh dari yang terbaru sampai jumlah baris mencapai `batas`; blok pertama yang melewati batas ikut utuh.
 */
export function ekorBlok(blok: string[][], batas: number | undefined): string[] {
  if (batas === undefined || batas < 0) return blok.flat()
  const out: string[][] = []
  let n = 0
  for (let i = blok.length - 1; i >= 0 && n < batas; i--) {
    const b = blok[i] as string[]
    out.unshift(b)
    n += b.length
  }
  return out.flat()
}

/** Baris ala Claude Code dari satu transkrip; hanya `batas` baris terakhir (blok utuh dari ekor). */
export function barisTerminal(berkas: string, opsi: { batas?: number } = {}): string[] {
  if (!existsSync(berkas)) return []
  const blok: string[][] = []
  const tambah = (awalan: string, teks: string, md = false) => {
    const [pertama, ...lain] = teks
      .split('\n')
      .map((l) => (md ? bersihkanMarkdown(l) : l))
      .filter((l, i) => i === 0 || l.trim())
    blok.push([
      `${awalan}${potong(pertama ?? '', MAKS_BARIS)}`,
      ...lain.map((l) => `  ${potong(l, MAKS_BARIS)}`),
    ])
  }
  for (const raw of readFileSync(berkas, 'utf8').split('\n')) {
    if (!raw.trim()) continue
    let e: {
      type?: string
      isMeta?: boolean
      isSidechain?: boolean
      message?: { content?: unknown }
    }
    try {
      e = JSON.parse(raw)
    } catch {
      continue
    }
    const c = e.message?.content
    if (e.type === 'user') {
      if (e.isMeta) continue
      if (typeof c === 'string') {
        const t = teksPengguna(c)
        if (t) tambah('> ', t)
      } else if (Array.isArray(c))
        for (const b of c as Record<string, unknown>[]) {
          if (b.type === 'text' && typeof b.text === 'string') {
            const t = teksPengguna(b.text)
            if (t) tambah('> ', t)
          } else if (b.type === 'tool_result')
            blok.push([
              `  ⎿  ${b.is_error ? '⚠ ' : ''}${potong(barisPertama(b.content) || '(tanpa keluaran)', MAKS_BARIS)}`,
            ])
        }
    } else if (e.type === 'assistant' && Array.isArray(c))
      for (const b of c as Record<string, unknown>[]) {
        if (b.type === 'text' && typeof b.text === 'string' && b.text.trim())
          tambah('⏺ ', b.text, true)
        else if (b.type === 'thinking' && typeof b.thinking === 'string' && b.thinking.trim())
          tambah('✻ ', bersihkanMarkdown(barisPertama(b.thinking)))
        else if (b.type === 'tool_use')
          blok.push([
            `⏺ ${potong(ringkasAlat(String(b.name), (b.input ?? {}) as Record<string, unknown>), MAKS_BARIS)}`,
          ])
      }
  }
  return ekorBlok(blok, opsi.batas)
}
