// Lajur Dashboard (docs/RANCANGAN-KERJA-V2.md R-5.2, R-6.4, R-9.1): tiap kerja ditempatkan di satu
// lajur — Butuh kamu (dengan satu aksi utama), AI sedang jalan, Menunggu pihak lain, Antre,
// Ditunda, atau Selesai. Fungsi murni: masukannya kerja.json + hasil gerbang catatan.
import type { PeriksaCatatan } from './catatan.ts'
import { type Gabungan, langkahGabungan } from './gabung.ts'
import { adalahKerjaLokal, type Kerja } from './kerja.ts'
import type { FaseSesi } from './sesi.ts'

export type AksiButuh =
  | { jenis: 'buka'; label: string }
  | { jenis: 'terminal'; label: string }
  | { jenis: 'fase'; label: string; fase: FaseSesi }
  | { jenis: 'tahap'; label: string; tahap: 'selesai' }

export interface ButuhKamu {
  key: string
  judul: string
  /** Kenapa tiket ini menunggu Tams (satu kalimat). */
  alasan: string
  /** Titik sentuh rancangan bila relevan: A setujui rencana, B review hasil, C serah, D staging. */
  titik?: 'A' | 'B' | 'C' | 'D'
  aksi: AksiButuh
}

export type Lajur = 'butuh' | 'ai' | 'pihak-lain' | 'antre' | 'ditunda' | 'selesai' | 'diam'

export interface PosisiLajur {
  lajur: Lajur
  key: string
  judul: string
  alasan: string
  butuh?: ButuhKamu
}

type Periksa = { brief: PeriksaCatatan; akhir: PeriksaCatatan }

export function butuhKamu(k: Kerja, periksa: Periksa): ButuhKamu | null {
  const dasar = { key: k.key, judul: k.judul }
  if (k.tahap === 'selesai' || k.ditunda) return null
  const tanya = k.pertanyaan.filter((p) => !p.jawaban).length
  if (tanya)
    return {
      ...dasar,
      alasan: `${tanya} pertanyaan menunggu jawabanmu`,
      aksi: { jenis: 'buka', label: 'Jawab' },
    }
  // Pergantian otomatis antrean slot (K21) berhenti di kerja ini: dilewati (selesai di Qolab) atau gagal.
  const w = k.peringatanAntre
  if (w && !k.slot)
    return w.jenis === 'dilewati'
      ? {
          ...dasar,
          alasan: `Dilewati dari antrean slot ${w.slot}: ${w.alasan}`,
          aksi: { jenis: 'tahap', label: 'Tandai selesai', tahap: 'selesai' },
        }
      : {
          ...dasar,
          alasan: `Penempatan otomatis ke slot ${w.slot} gagal: ${w.alasan}`,
          aksi: { jenis: 'buka', label: 'Lihat' },
        }
  const s = k.sesi
  if (s?.status === 'bekerja') return null
  if (s?.status === 'menunggu')
    return {
      ...dasar,
      alasan: s.pesan ?? 'Claude menunggu kamu',
      aksi:
        s.mode === 'terminal'
          ? { jenis: 'terminal', label: 'Buka terminal' }
          : { jenis: 'buka', label: 'Lihat hasil' },
    }
  // Sesudah push: buat MR (C); setelah MR di-merge ke development, kirim Qolab Code Complete (D).
  // Deploy dan cek staging tugas tim lain (K19).
  if (k.push) {
    // Kerja lokal (tanpa tiket Qolab): tidak ada status Qolab untuk diubah; cukup tandai selesai.
    if (k.merge && adalahKerjaLokal(k))
      return {
        ...dasar,
        titik: 'D',
        alasan: 'MR sudah di-merge ke development: tandai selesai',
        aksi: { jenis: 'tahap', label: 'Tandai selesai', tahap: 'selesai' },
      }
    if (k.merge)
      return {
        ...dasar,
        titik: 'D',
        alasan:
          'MR sudah di-merge ke development: ubah status Qolab ke Code Complete lalu tandai selesai',
        aksi: { jenis: 'buka', label: 'Qolab' },
      }
    if (!k.mr)
      return {
        ...dasar,
        titik: 'C',
        alasan: `Sudah di-push ke ${k.push.branch}: buat MR di GitLab lalu tempel link-nya`,
        aksi: { jenis: 'buka', label: 'Salin deskripsi MR' },
      }
    return null // MR menunggu review/merge: lajur pihak lain
  }
  const awal = k.tahap === 'diambil' || k.tahap === 'dipelajari'
  if (awal && !periksa.brief.ok)
    return {
      ...dasar,
      alasan: 'Belum dikerjakan: jalankan fase Otomatis (Pahami + Kerjakan, tanpa ◆A)',
      aksi: { jenis: 'fase', label: 'Kerjakan otomatis', fase: 'otomatis' },
    }
  if (awal)
    return {
      ...dasar,
      titik: 'A',
      alasan: 'Brief siap: setujui rencana',
      aksi: { jenis: 'fase', label: 'Setujui & Kerjakan', fase: 'kerjakan' },
    }
  if ((k.tahap === 'dikerjakan' || k.tahap === 'diverifikasi') && !periksa.akhir.ok)
    return {
      ...dasar,
      alasan: `Catatan akhir belum lengkap (${periksa.akhir.masalah.length} masalah): lanjutkan Kerjakan`,
      aksi: { jenis: 'fase', label: 'Lanjutkan Kerjakan', fase: 'kerjakan' },
    }
  if (k.tahap === 'diverifikasi' || (k.tahap === 'dikerjakan' && periksa.akhir.ok))
    return {
      ...dasar,
      titik: 'B',
      alasan: 'Hasil siap direview',
      aksi: { jenis: 'buka', label: 'Review' },
    }
  if (k.tahap === 'didokumentasikan' && k.commit.length) {
    const ci = k.gerbang?.ci
    return ci && ci.hasil !== 'gagal'
      ? {
          ...dasar,
          titik: 'C',
          alasan: `Gerbang CI ${ci.hasil}: push dari kartu Serahkan`,
          aksi: { jenis: 'buka', label: 'Push' },
        }
      : {
          ...dasar,
          titik: 'C',
          alasan: ci
            ? 'Gerbang CI gagal: jalankan fase Serahkan'
            : 'Siap diserahkan: merge development dan gerbang CI',
          aksi: { jenis: 'fase', label: 'Jalankan Serahkan', fase: 'serahkan' },
        }
  }
  return null
}

/** Butir Butuh kamu untuk gabungan (K20); tujuannya selalu kartu "Siap digabung" di Workspace. */
export interface ButirGabungan {
  judul: string
  alasan: string
}

/**
 * Gabungan aktif butuh langkah Tams (lanjutkan, konflik, gerbang, push, tempel MR), atau tiket siap
 * digabung (dua atau lebih) saat belum ada gabungan. Gabungan yang menunggu review/merge bukan
 * urusan Tams.
 */
export function butuhGabungan(g: Gabungan | null, jumlahCalon: number): ButirGabungan | null {
  if (g && !g.merge) {
    if (g.push && g.mr) return null
    // Integrasi yang berjalan normal tidak perlu Tams; tonggak (gerbang CI) dipicu Tams sendiri.
    if (
      g.diSlot &&
      !g.push &&
      !g.gerbangCi &&
      !g.ditahan &&
      !g.tiket.some((t) => t.status === 'konflik')
    )
      return null
    return { judul: g.branch, alasan: langkahGabungan(g).alasan }
  }
  if (jumlahCalon >= 2)
    return {
      judul: 'Gabungkan untuk MR',
      alasan: `${jumlahCalon} tiket siap digabung menjadi satu MR`,
    }
  return null
}

/** Lajur sebuah kerja untuk Dashboard. `gabungan` = nama branch bila tiket ini masuk gabungan aktif. */
export function lajurKerja(k: Kerja, periksa: Periksa, gabungan?: string | null): PosisiLajur {
  const dasar = { key: k.key, judul: k.judul }
  if (k.tahap === 'selesai') return { ...dasar, lajur: 'selesai', alasan: 'Selesai' }
  if (k.ditunda) return { ...dasar, lajur: 'ditunda', alasan: k.ditunda.alasan ?? 'Ditunda' }
  // Tiket di gabungan aktif yang belum di-push digerakkan oleh butir gabungan, bukan sendiri-sendiri.
  if (gabungan && !k.push && k.tahap === 'didokumentasikan')
    return { ...dasar, lajur: 'diam', alasan: `Masuk gabungan ${gabungan}` }
  const b = butuhKamu(k, periksa)
  if (b) return { ...dasar, lajur: 'butuh', alasan: b.alasan, butuh: b }
  if (k.sesi?.status === 'bekerja')
    return { ...dasar, lajur: 'ai', alasan: `Claude: ${k.sesi.fase} (${k.sesi.mode})` }
  if (k.push)
    return {
      ...dasar,
      lajur: 'pihak-lain',
      alasan: k.mr ? 'MR menunggu review/merge ke development' : 'Menunggu MR dibuat',
    }
  if (k.antre && !k.slot)
    return {
      ...dasar,
      lajur: 'antre',
      alasan: k.antre.slot ? `Antre di slot ${k.antre.slot}` : 'Menunggu slot kosong',
    }
  return { ...dasar, lajur: 'diam', alasan: 'Tidak ada langkah berikutnya yang jelas' }
}
