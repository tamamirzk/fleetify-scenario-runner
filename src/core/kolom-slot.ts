// Penyusun halaman Workspace (docs/EVALUASI-SPRINT-2026-12.md E3): kolom slot paralel dan antrean
// bersih. Murni (tanpa git, berkas, atau jaringan): server menyuntikkan keadaan slot dan kerja.
import { type Kerja, TAHAP, type Tahap } from './kerja.ts'

export interface InfoSlot {
  n: number
  chat: boolean
  branch: string | null
  portWeb: number
  api: boolean
  web: boolean
}

export type StatusKolom = 'bekerja' | 'menunggu' | 'tanpa-sesi' | 'kosong'

export interface KolomSlot {
  n: number
  chat: boolean
  portWeb: number
  /** Slot dipakai gabungan integrasi (bukan tiket). */
  integrasi: boolean
  tiket: {
    key: string
    judul: string
    tahap: Tahap
    /** 1–6 */
    tahapKe: number
    kriteria: { lulus: number; total: number }
  } | null
  /** Tiket lain yang gabung klaster di slot yang sama. */
  klaster: string[]
  status: StatusKolom
  statusTeks: string
  /** Pertanyaan terbuka: harus dijawab Tams di chat. */
  pertanyaan: string[]
  /** Peringatan bila slot janggal (mis. memegang branch tanpa tiket aktif); null = wajar. */
  janggal: string | null
}

/** Branch yang wajar dipegang slot tanpa tiket. */
const BRANCH_NETRAL = /^(development|master|main)$/

export function susunKolomSlot(o: {
  slot: InfoSlot[]
  kerja: Kerja[]
  /** Nomor slot yang dipakai gabungan integrasi aktif. */
  integrasiSlot?: number | null
}): KolomSlot[] {
  return o.slot.map((s) => {
    const aktif = o.kerja.filter((k) => k.slot === s.n && k.tahap !== 'selesai')
    // Pemegang utama = tiket yang sesinya bekerja, kalau tidak yang pertama; sisanya klaster.
    const utama = aktif.find((k) => k.sesi?.status === 'bekerja') ?? aktif[0] ?? null
    const klaster = aktif.filter((k) => k !== utama).map((k) => k.key)
    const integrasi = o.integrasiSlot === s.n && !utama
    const terbuka = utama?.pertanyaan.filter((p) => !p.jawaban) ?? []
    let status: StatusKolom = 'kosong'
    let statusTeks = s.chat ? 'Slot chat: tanpa tiket' : integrasi ? 'Slot integrasi' : 'Kosong'
    if (utama) {
      if (utama.sesi?.status === 'bekerja') {
        status = 'bekerja'
        statusTeks = 'Claude bekerja'
      } else if (terbuka.length || utama.sesi?.status === 'menunggu') {
        status = 'menunggu'
        statusTeks = terbuka.length
          ? `Menunggu kamu · ${terbuka.length} pertanyaan`
          : 'Menunggu kamu'
      } else {
        status = 'tanpa-sesi'
        statusTeks = 'Tidak ada sesi'
      }
    }
    const netral = !s.branch || BRANCH_NETRAL.test(s.branch)
    const janggal =
      !utama && !s.chat && !integrasi && !netral
        ? `Memegang branch ${s.branch} tanpa tiket aktif`
        : null
    return {
      n: s.n,
      chat: s.chat,
      portWeb: s.portWeb,
      integrasi,
      tiket: utama
        ? {
            key: utama.key,
            judul: utama.judul,
            tahap: utama.tahap,
            tahapKe: TAHAP.indexOf(utama.tahap) + 1,
            kriteria: {
              lulus: utama.verifikasi.filter((c) => c.hasil === 'lulus').length,
              total: utama.verifikasi.length,
            },
          }
        : null,
      klaster,
      status,
      statusTeks,
      pertanyaan: terbuka.map((p) => p.teks),
      janggal,
    }
  })
}

/** Status Qolab yang berarti tiket tidak lagi menunggu pekerjaan (selesai atau dibatalkan/diarsipkan). */
const STATUS_TUTUP = /^(done|cancel+ed|archiv|batal|selesai)/i

export interface ButirAntre {
  key: string
  judul: string
  at?: string
}

/**
 * Antrean global yang bersih: buang tiket yang sudah tergabung (gabungan aktif atau di-merge),
 * sudah di-push, diarsipkan/dibatalkan di Qolab, atau selesai.
 */
export function bersihkanAntrean(
  kerja: Kerja[],
  tergabung: Iterable<string> = [],
): { antre: ButirAntre[]; dibuang: number } {
  const gabung = new Set(tergabung)
  const bersih = (k: Kerja) =>
    !!k.antre &&
    k.antre.slot === undefined &&
    !k.slot &&
    k.tahap !== 'selesai' &&
    !k.merge &&
    !k.push &&
    !gabung.has(k.key) &&
    !STATUS_TUTUP.test(k.plane?.status_baru ?? k.plane?.status ?? '')
  const kandidat = kerja.filter((k) => !!k.antre && k.antre.slot === undefined && !k.slot)
  const antre = kandidat
    .filter(bersih)
    .sort((a, b) => (a.antre?.at ?? '').localeCompare(b.antre?.at ?? ''))
    .map((k) => ({ key: k.key, judul: k.judul, at: k.antre?.at }))
  return { antre, dibuang: kandidat.length - antre.length }
}
