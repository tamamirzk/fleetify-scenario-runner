// Papan tugas kantor (Qolab, https://forest-hub.id) lewat Board API-nya (header X-API-Key, token
// pribadi dari Settings → API Tokens). Menggantikan Qolab: "Tugas saya", ambil tiket, komentar, dan
// pindah status (= pindah kolom). Komentar dan pindah status terlihat tim: hanya dipanggil setelah
// dikonfirmasi pengguna. Bacaan disimpan sementara supaya panel tidak memukul Qolab tiap render.
import { config } from './config.ts'

export interface Tugas {
  /** Kunci tiket, mis. FMS-87 (sama dengan field `tiket` skenario). */
  key: string
  judul: string
  /** Nama kolom Qolab, mis. "Ready in Staging and for Testing". */
  status: string
  /** id kolom. */
  statusId: string
  /** Grup ala papan: backlog | unstarted | started | completed | cancelled (diturunkan dari kolom). */
  grup: string
  prioritas: string
  label: { nama: string; warna: string }[]
  tenggat: string | null
  diubah: string | null
  url: string
  /** Kolom Done (atau QOLAB_STATUS_SELESAI) dan kolom batal; panel menyembunyikannya bawaan. */
  selesai: boolean
}

/** Kolom board, urut seperti papan Qolab. */
export interface StatusTugas {
  id: string
  nama: string
  grup: string
  warna: string
  selesai: boolean
}

export interface Tiket {
  key: string
  /** id tugas di Qolab (untuk komentar/pindah status). */
  id: string
  /** id board (disimpan di kerja.json sebagai `plane.projectId` untuk kompatibilitas). */
  projectId: string
  judul: string
  /** Deskripsi tugas apa adanya (Markdown). */
  deskripsi: string
  status: string
  prioritas: string
  url: string
}

type Obj = Record<string, unknown>
type Kolom = { id: string; name: string; color: string; position: number; is_done: boolean }

export const URUT_GRUP = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'cancelled']
const URUT_PRIORITAS = ['urgent', 'high', 'medium', 'low', 'none']
const PRIORITAS: Record<string, string> = {
  URGENT: 'urgent',
  HIGH: 'high',
  NORMAL: 'medium',
  LOW: 'low',
}
const pos = (arr: string[], v: string) => (arr.includes(v) ? arr.indexOf(v) : arr.length)

/** Kolom Qolab → grup ala papan (untuk warna dan urutan di panel). */
export function grupKolom(k: Kolom, pertama: boolean): string {
  const n = k.name.toLowerCase()
  if (/cancel|batal/.test(n)) return 'cancelled'
  if (k.is_done) return 'completed'
  if (/backlog/.test(n) || (pertama && !/todo|to do/.test(n))) return 'backlog'
  if (/todo|to do|siap dikerjakan/.test(n)) return 'unstarted'
  return 'started'
}

/** Kolom board → status urut posisi; selesai = kolom batal atau namanya ada di daftar selesai. */
export function urutKolom(kolom: Kolom[], selesaiNama: string[] = ['Done']): StatusTugas[] {
  const selesai = new Set(selesaiNama.map((x) => x.toLowerCase()))
  const urut = [...kolom].sort((a, b) => a.position - b.position)
  return urut.map((k, i) => {
    const grup = grupKolom(k, i === 0)
    return {
      id: k.id,
      nama: k.name,
      grup,
      warna: k.color ?? '',
      selesai: grup === 'cancelled' || selesai.has(k.name.toLowerCase()),
    }
  })
}

/** Tugas board milik `meId` → Tugas (termasuk yang selesai, ditandai), urut kolom, prioritas, nomor. */
export function petakanTugas(
  tugas: Obj[],
  o: { meId: string; status: StatusTugas[]; urlTugas: (id: string) => string },
): Tugas[] {
  const kolom = new Map(o.status.map((s, i) => [s.id, { ...s, i }]))
  const out: (Tugas & { i: number })[] = []
  for (const t of tugas) {
    const assignees = Array.isArray(t.assignees) ? (t.assignees as Obj[]).map((a) => a.id) : []
    if (!assignees.includes(o.meId)) continue
    const k = kolom.get(String(t.column_id))
    out.push({
      key: String(t.key),
      judul: String(t.title ?? ''),
      status: k?.nama ?? '',
      statusId: String(t.column_id ?? ''),
      grup: k?.grup ?? 'unstarted',
      prioritas: PRIORITAS[String(t.priority)] ?? 'none',
      label: (Array.isArray(t.labels) ? (t.labels as Obj[]) : []).map((l) => ({
        nama: String(l.name),
        warna: String(l.color ?? ''),
      })),
      tenggat: (t.due_date as string | null) ?? null,
      diubah: (t.completed_at as string | null) ?? (t.created_at as string | null) ?? null,
      url: o.urlTugas(String(t.id)),
      selesai: k?.selesai ?? false,
      i: k?.i ?? 99,
    })
  }
  const nomor = (key: string) => Number(key.split('-').pop())
  return out
    .sort(
      (a, b) =>
        a.i - b.i ||
        pos(URUT_PRIORITAS, a.prioritas) - pos(URUT_PRIORITAS, b.prioritas) ||
        nomor(a.key) - nomor(b.key),
    )
    .map(({ i: _i, ...t }) => t)
}

/** id pengguna pemilik token: satu-satunya assignee yang ada di semua tugas "assigned to me". */
export function idSaya(tugasSayaQolab: Obj[]): string | null {
  const hitung = new Map<string, number>()
  for (const t of tugasSayaQolab)
    for (const a of (Array.isArray(t.assignees) ? t.assignees : []) as Obj[])
      hitung.set(String(a.id), (hitung.get(String(a.id)) ?? 0) + 1)
  const semua = [...hitung].filter(([, n]) => n === tugasSayaQolab.length).map(([id]) => id)
  return semua.length === 1 ? (semua[0] as string) : (semua[0] ?? null)
}

export const qolabDikonfigurasi = () => !!(config.qolab.apiKey && config.qolab.url)

async function ambil(
  jalur: string,
  kirim?: { metode: 'POST' | 'PATCH'; data: unknown },
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${config.qolab.url}/api/v1${jalur}`, {
    method: kirim?.metode ?? 'GET',
    headers: {
      'X-API-Key': config.qolab.apiKey ?? '',
      Accept: 'application/json',
      ...(kirim ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(kirim ? { body: JSON.stringify(kirim.data) } : {}),
  })
  const teks = await res.text()
  let body: unknown = teks
  try {
    body = JSON.parse(teks)
  } catch {}
  return { status: res.status, body }
}

async function wajib(
  jalur: string,
  label: string,
  kirim?: { metode: 'POST' | 'PATCH'; data: unknown },
): Promise<Obj> {
  if (!qolabDikonfigurasi())
    throw new Error('Qolab belum dikonfigurasi (QOLAB_URL dan QOLAB_API_KEY di .env)')
  const r = await ambil(jalur, kirim)
  if (r.status === 401 || r.status === 403)
    throw new Error(
      `Qolab menolak token (${r.status}) saat ${label}; periksa QOLAB_API_KEY di .env`,
    )
  if (typeof r.body === 'string')
    throw new Error(`Qolab tidak menjawab JSON saat ${label}; QOLAB_URL harus alamat API`)
  if (r.status >= 400) {
    const pesan = ((r.body as Obj).error as Obj | undefined)?.message
    throw new Error(`Qolab ${r.status} saat ${label}${pesan ? `: ${pesan}` : ''}`)
  }
  return r.body as Obj
}

const daftar = (b: Obj) => (Array.isArray(b.data) ? b.data : []) as Obj[]

/** Alamat web satu tugas (laci tugas di papan). */
export const urlTugas = (boardId: string, taskId: string) =>
  `${config.qolab.webUrl}/board/${boardId}?task=${taskId}`

// ── Board ───────────────────────────────────────────────────────────────────────────────
let cacheBoard: { at: number; daftar: Obj[] } | null = null
const UMUR_BOARD = 10 * 60_000

/** Board dengan awalan kunci `prefix` (mis. FMS). Daftar board disimpan 10 menit. */
async function boardDenganAwalan(prefix: string): Promise<Obj> {
  if (!cacheBoard || Date.now() - cacheBoard.at > UMUR_BOARD)
    cacheBoard = { at: Date.now(), daftar: daftar(await wajib('/boards', 'membaca board')) }
  const b = cacheBoard.daftar.find((x) => String(x.key_prefix) === prefix)
  if (!b) throw new Error(`Board ${prefix} tidak ada di Qolab (atau token tidak punya akses)`)
  return b
}

const detailBoard = (id: string) => wajib(`/boards/${id}`, 'membaca board')

// ── Tugas saya ──────────────────────────────────────────────────────────────────────────
let cache: {
  at: number
  data: { saya: string; project: string; status: StatusTugas[]; tugas: Tugas[] }
} | null = null
const UMUR_CACHE = 60_000
/** Kapan daftar Tugas saya terakhir diambil (ISO), atau null bila belum pernah. */
export const waktuTugasSaya = () => (cache ? new Date(cache.at).toISOString() : null)
/** Daftar Tugas saya terakhir yang tersimpan, berapa pun umurnya (null bila belum pernah). */
export const tugasSayaTersimpan = () => cache?.data ?? null

/** Tugas saya di board QOLAB_BOARD (termasuk yang sudah selesai). `segarkan` melewati cache. */
export async function tugasSaya(segarkan = false) {
  if (!qolabDikonfigurasi())
    throw new Error('Qolab belum dikonfigurasi (QOLAB_URL dan QOLAB_API_KEY di .env)')
  if (!segarkan && cache && Date.now() - cache.at < UMUR_CACHE)
    return { ...cache.data, cache: true }
  const b = await boardDenganAwalan(config.qolab.board)
  const [detail, punyaSaya] = await Promise.all([
    detailBoard(String(b.id)),
    wajib('/tasks/assigned-to-me', 'membaca tugas saya').then(daftar),
  ])
  const status = urutKolom(
    (Array.isArray(detail.columns) ? detail.columns : []) as Kolom[],
    config.qolab.statusSelesai,
  )
  const me = idSaya(punyaSaya)
  const tugas = me
    ? petakanTugas((Array.isArray(detail.tasks) ? detail.tasks : []) as Obj[], {
        meId: me,
        status,
        urlTugas: (id) => urlTugas(String(b.id), id),
      })
    : []
  const anggota = ((Array.isArray(detail.members) ? detail.members : []) as Obj[]).find(
    (m) => m.user_id === me,
  )
  const data = {
    saya: String(anggota?.display_name ?? ''),
    project: String(detail.name ?? config.qolab.board),
    status,
    tugas,
  }
  cache = { at: Date.now(), data }
  return { ...data, cache: false }
}

// ── Satu tiket: ambil, komentar, pindah status (tahap Kerja) ─────────────────────────────

/** Satu tiket lengkap (dengan deskripsi) berdasarkan kunci, mis. "FMS-87" (board mana pun). */
export async function ambilTiket(key: string): Promise<Tiket> {
  const m = key.match(/^([A-Z]+)-(\d+)$/)
  if (!m) throw new Error(`Kunci tiket tidak sah: ${key} (format FMS-87)`)
  const b = await boardDenganAwalan(m[1] as string)
  const detail = await detailBoard(String(b.id))
  const kartu = ((Array.isArray(detail.tasks) ? detail.tasks : []) as Obj[]).find(
    (t) => t.key === key,
  )
  if (!kartu) throw new Error(`Tiket ${key} tidak ada di Qolab`)
  const t = await wajib(`/tasks/${kartu.id}`, `membaca ${key}`)
  const kolom = (t.column ?? {}) as Obj
  return {
    key,
    id: String(t.id),
    projectId: String(b.id),
    judul: String(t.title ?? ''),
    deskripsi: String(t.description ?? ''),
    status: String(kolom.name ?? ''),
    prioritas: PRIORITAS[String(t.priority)] ?? 'none',
    url: urlTugas(String(b.id), String(t.id)),
  }
}

/** Batas panjang komentar Qolab. */
export const BATAS_KOMENTAR = 5000

/** Kirim komentar (teks/Markdown) ke tiket. Terlihat tim: panggil hanya setelah dikonfirmasi. */
export async function komentarTiket(t: { id: string }, teks: string) {
  const body =
    teks.length > BATAS_KOMENTAR ? `${teks.slice(0, BATAS_KOMENTAR - 1).trimEnd()}…` : teks
  await wajib(`/tasks/${t.id}/comments`, 'mengirim komentar', {
    metode: 'POST',
    data: { body },
  })
  cache = null
}

/** Pindahkan tiket ke kolom bernama `nama`. Terlihat tim: panggil hanya setelah dikonfirmasi. */
export async function pindahStatusTiket(t: { id: string; projectId: string }, nama: string) {
  const detail = await detailBoard(t.projectId)
  const kolom = (Array.isArray(detail.columns) ? detail.columns : []) as Kolom[]
  const k = kolom.find((x) => x.name.toLowerCase() === nama.toLowerCase())
  if (!k)
    throw new Error(
      `Status "${nama}" tidak ada; pilih: ${[...kolom]
        .sort((a, b) => a.position - b.position)
        .map((x) => x.name)
        .join(', ')}`,
    )
  await wajib(`/tasks/${t.id}/move`, 'memindah status', {
    metode: 'POST',
    data: { column_id: k.id },
  })
  cache = null
  return k.name
}

/** Status kolom board (untuk pilihan "pindah status" di panel). */
export async function statusBoard(boardId: string): Promise<StatusTugas[]> {
  const detail = await detailBoard(boardId)
  return urutKolom(
    (Array.isArray(detail.columns) ? detail.columns : []) as Kolom[],
    config.qolab.statusSelesai,
  )
}

/** Klien Qolab yang dipakai pindah status per kunci; bisa diganti tiruan di tes. */
export interface KlienPindah {
  ambilTiket: (key: string) => Promise<Pick<Tiket, 'id' | 'projectId' | 'status'>>
  pindahStatusTiket: (t: { id: string; projectId: string }, nama: string) => Promise<string>
}

/**
 * Pindahkan tiket (berdasarkan kunci, tanpa perlu sudah diambil) ke kolom `nama` di Qolab: drag kartu
 * di papan Tugas saya. Terlihat tim: pemanggil (server) menuntut konfirmasi dari dialog panel.
 * Status yang sama tidak memanggil Qolab untuk menulis.
 */
export async function pindahStatusKunci(
  key: string,
  nama: string,
  klien: KlienPindah = { ambilTiket, pindahStatusTiket },
): Promise<{ key: string; status: string; berubah: boolean }> {
  const t = await klien.ambilTiket(key)
  if (t.status.toLowerCase() === nama.toLowerCase())
    return { key, status: t.status, berubah: false }
  const baru = await klien.pindahStatusTiket(t, nama)
  return { key, status: baru, berubah: true }
}
