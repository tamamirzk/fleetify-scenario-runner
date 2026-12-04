// bun run kerja — monitoring dan dokumentasi tugas Qolab (docs/KERJA.md). Dipakai di sesi Claude Code dan langsung.
//   bun run kerja daftar
//   bun run kerja ambil FMS-87                  salin tiket dari Qolab ke kerja/FMS-87/
//   bun run kerja lihat FMS-87 [--singkat]      ringkasan keadaan (--singkat: dua baris)
//   bun run kerja tahap FMS-87 dipelajari "catatan"
//   bun run kerja target FMS-87 target.json     sasaran potret (halaman + query DB)
//   bun run kerja potret FMS-87 sebelum|sesudah [--rinci]
//   bun run kerja gerbang FMS-87 fokus|ci [--dir ~/work/fleetify/v2] [--rinci]   satu baris + log
//   bun run kerja kesehatan [FMS-87]           layanan v2, Prisma, worktree API, komputer
//   bun run kerja catatan FMS-87 [brief|akhir] [--render]   gerbang catatan; --render cetak dokumen
//   bun run kerja tanya FMS-87 "pertanyaan" [--usul "a" --usul "b"] [--judul "≤80"]
//   bun run kerja jawab FMS-87 <no> "jawaban"            jawaban Tams → keputusan
//   bun run kerja putuskan FMS-87 "keputusan" [--alasan "…"] [--oleh ai|tams] [--judul "≤80"] [--mengganti <id>]
//   bun run kerja ringkas KEY --masalah "…" --diminta "…" [--epik "…"] [--pelapor "…"] [--terkait "FMS-262:judul"]...
//   Laporan format 2 (kerja baru; lima kartu, butir hanya ditambah):
//   bun run kerja masalah KEY "ringkas" [--penyebab "…"]
//   bun run kerja temuan KEY "teks" --jenis penyebab|sampingan|risiko|data-uji [--rinci "…" | --rinci-berkas f] [--judul "≤80"] [--koreksi n]
//   bun run kerja lakukan KEY "teks" [--rencana] [--commit sha] [--koreksi n]
//   bun run kerja catat-banyak KEY <berkas.json|->   array {jenis: lakukan|temuan|putuskan|tanya|ringkas|masalah|cek, ...}; semua atau tidak sama sekali
//   bun run kerja hasil KEY "penyelesaian" [--sementara] [--belum "…"]... [--tabel-berkas f.json]
//   bun run kerja minta-ubah FMS-87 A|B "teks"  ·  bun run kerja ubah-selesai FMS-87 <no>
//   bun run kerja staging FMS-87 tambah "teks" | centang <no> | batal <no>
//   bun run kerja tunda FMS-87 ["alasan"]  ·  bun run kerja aktifkan FMS-87
//   bun run kerja slot FMS-87 <1|2|3>  ·  antre FMS-87 [--slot n]  ·  lepas FMS-87   (slot paralel)
//   bun run kerja antre-urut FMS-87 naik|turun  ·  antre-pindah FMS-87 <n|global>  ·  antre-mulai <n>
//   bun run kerja gabung calon|buat [branch] KEY...|lanjut|keluarkan KEY|batal|gerbang|push|mr <url>|lihat   (Gabungkan untuk MR, K20)
//   bun run kerja workspace                  slot, antrean per slot, Antre global, komputer
//   bun run kerja panen FMS-87 [--modul fleet] [--tulis]   catatan → docs-site (pratinjau tanpa --tulis)
//   bun run kerja biaya FMS-87 | --sprint <dari> <sampai>   token & USD per model/tahap (config/harga-model.json)
//   bun run kerja metrik [FMS-87]            lama per tahap, kerja ulang, token sesi Claude
//   bun run kerja cek FMS-87 lulus|gagal|belum|tidak-dibuat "kriteria" ["bukti"] [--ringkas "≤60 char"] [--alasan "…"]
//   bun run kerja catat FMS-87 --skenario slug [--branch feat/x --commit abc123 --worktree dir]
//   bun run kerja qolab FMS-87 komentar ["catatan"] [--ya]   tanpa --ya: pratinjau saja (alias lama: plane)
//   bun run kerja qolab FMS-87 status "Done" [--ya]

import { readFileSync } from 'node:fs'
import { antreanSlot, slotAntre } from './core/antrean.ts'
import {
  centangCekStaging,
  jawabPertanyaan,
  renderCatatan,
  ringkasPeriksaCatatan,
  selesaikanMintaUbah,
  tambahCekStaging,
  tambahKeputusan,
  tambahMintaUbah,
  tambahPertanyaan,
} from './core/catatan.ts'
import { integrasiAktif, langkahGabungan, namaGabunganBawaan } from './core/gabung.ts'
import { ringkasGerbang } from './core/gerbang.ts'
import {
  bacaBerkasKerja,
  bacaKerja,
  daftarKerja,
  dataCatatan,
  FASE,
  type Fase,
  formatDua,
  HASIL_CEK,
  type HasilCek,
  type Kerja,
  komentarHtml,
  LABEL_TAHAP,
  TAHAP,
  type Tahap,
} from './core/kerja.ts'
import {
  ambilKerja,
  antrekanKerja,
  aturUrutAntre,
  batalkanGabungan,
  buatGabungan,
  calonGabungKerja,
  catatBanyak,
  catatKerja,
  cekKerja,
  gerbangGabungan,
  gerbangKerja,
  integrasikan,
  jalankanAntreanSlot,
  keadaanGabungan,
  keluarkanDariGabungan,
  komentarKePlane,
  lanjutGabungan,
  lanjutIntegrasi,
  laporanLengkap,
  lepasSlotKerja,
  mulaiIntegrasi,
  panenKerja,
  pemakaiSlot,
  periksaCatatanKerja,
  pindahAntre,
  potretKerja,
  pushGabungan,
  ringkasKerja,
  semuaMetrik,
  setTahap,
  setTarget,
  simpanLinkMrGabungan,
  slotKerja,
  statusKePlane,
  statusSingkat,
  tahanIntegrasi,
  tempatkanDiSlot,
  tundaKerja,
  ubahDataCatatan,
  ubahLaporan,
} from './core/kerja-aksi.ts'
import { AWALAN_LOKAL, type AwalanLokal, buatKerjaLokal } from './core/kerja-lokal.ts'
import { periksaKesehatan, ringkasKesehatan } from './core/kesehatan.ts'
import { bacaKomputer } from './core/komputer.ts'
import {
  bacaTabel,
  renderLaporanMd,
  setHasil,
  setMasalah,
  tambahDilakukan,
  tambahTemuan,
} from './core/laporan-kerja.ts'
import { closeSharedBrowser } from './core/lib.ts'
import {
  denganSlot,
  keadaanSlot,
  migrasiSlot,
  type NomorSlot,
  nyalakanSlot,
  SLOT_CHAT,
  semuaSlot,
} from './core/slot.ts'
import {
  bacaHarga,
  rincianSprint,
  rincianTiket,
  teksBiayaSprint,
  teksBiayaTiket,
} from './core/transkrip.ts'

const [perintah, key, ...sisa] = Bun.argv.slice(2)
const ya = sisa.includes('--ya')
const rinci = sisa.includes('--rinci')
// Opsi bernilai (`--alasan "…"`): nilainya bukan argumen posisi. Dulu ikut masuk, sehingga
// `kerja putuskan KEY "…" --alasan "x" --oleh tams` menempelkan "x tams" ke teks keputusan.
const OPSI_BERNILAI = new Set([
  '--alasan',
  '--branch',
  '--commit',
  '--dir',
  '--belum',
  '--diminta',
  '--epik',
  '--jenis',
  '--judul',
  '--koreksi',
  '--masalah',
  '--mengganti',
  '--modul',
  '--oleh',
  '--pelapor',
  '--pelepas',
  '--penyebab',
  '--rinci-berkas',
  '--ringkas',
  '--tabel-berkas',
  '--skenario',
  '--slot',
  '--terkait',
  '--usul',
  '--worktree',
])
// `--rinci` tanpa nilai = progres potret; bernilai hanya di `kerja temuan --rinci "…"`.
const bernilai = (x: string) => OPSI_BERNILAI.has(x) || (perintah === 'temuan' && x === '--rinci')
const posisi = sisa.filter(
  (x, i) => !x.startsWith('--') && !(i > 0 && bernilai(sisa[i - 1] as string)),
)
const opsi = (nama: string) => {
  const out: string[] = []
  sisa.forEach((x, i) => {
    if (x === `--${nama}` && sisa[i + 1]) out.push(sisa[i + 1] as string)
  })
  return out
}

function ringkas(k: Kerja) {
  const p = (f: Fase) => {
    const x = k.potret[f]
    return x
      ? `${x.layar.filter((l) => l.file).length}/${x.layar.length} layar, ${x.db.filter((d) => d.file).length}/${x.db.length} query · ${x.at}`
      : 'belum'
  }
  console.log(`${k.key} · ${k.judul}`)
  console.log(`  Tahap      : ${LABEL_TAHAP[k.tahap]} (${k.tahap})`)
  console.log(`  Qolab      : ${k.plane.status} · ${k.url}`)
  const tanda = { lulus: '✓', gagal: '×', belum: '○', 'tidak-dibuat': '⊘' } as const
  const v = k.verifikasi
  console.log(
    `  Verifikasi : ${v.length ? `${v.filter((c) => c.hasil === 'lulus').length} lulus, ${v.filter((c) => c.hasil === 'gagal').length} gagal, ${v.filter((c) => c.hasil === 'belum').length} belum${v.some((c) => c.hasil === 'tidak-dibuat') ? `, ${v.filter((c) => c.hasil === 'tidak-dibuat').length} tidak dibuat` : ''}` : 'belum ada kriteria'}`,
  )
  for (const c of v)
    console.log(
      `               ${tanda[c.hasil]} ${c.kriteria}${c.buktiRingkas || c.bukti ? ` — ${c.buktiRingkas ?? c.bukti}` : ''}`,
    )
  if (k.branch || k.commit.length)
    console.log(`  Kode v2    : ${k.branch ?? '-'} · commit ${k.commit.join(', ') || '-'}`)
  console.log(`  Target     : ${k.target.layar.length} layar, ${k.target.db.length} query`)
  console.log(`  Sebelum    : ${p('sebelum')}`)
  console.log(`  Sesudah    : ${p('sesudah')}`)
  console.log(`  Skenario   : ${k.skenario.join(', ') || '-'}`)
  if (formatDua(k)) {
    const h = k.hasil
    console.log(
      `  Laporan    : format 2 · masalah ${k.masalah ? '✓' : '○'} · ${k.temuan?.length ?? 0} temuan · ${k.keputusan.length} keputusan · ${k.dilakukan?.length ?? 0} dilakukan · hasil ${h ? (h.sementara ? 'sementara' : h.disetujui ? 'disetujui' : 'ditulis') : '○'}`,
    )
  } else
    console.log(
      `  Catatan    : ${bacaBerkasKerja(k.key, 'catatan.md') ? `ada (kerja/${k.key}/catatan.md)` : 'belum'}`,
    )
  console.log(`  Komentar   : ${k.plane.komentar_at ?? '-'}`)
}

/** Satu baris status terbaru di akhir perintah tulis, supaya AI tak perlu memanggil `lihat` lagi. */
const status = (k: Kerja | string) =>
  console.log(statusSingkat(typeof k === 'string' ? bacaKerja(k) : k))

const PAKAI =
  'Pakai: bun run kerja <daftar|ambil|baru|lihat|tahap|target|potret|gerbang|kesehatan|catatan|tanya|jawab|putuskan|ringkas|minta-ubah|ubah-selesai|staging|tunda|aktifkan|slot|antre|antre-urut|antre-pindah|antre-mulai|lepas|migrasi|integrasi|gabung|workspace|panen|metrik|biaya|cek|catat|catat-banyak|qolab> [KEY] ... (lihat docs/KERJA.md)'

try {
  switch (perintah) {
    case 'daftar': {
      const semua = daftarKerja()
      if (!semua.length) console.log('Belum ada kerja. Mulai: bun run kerja ambil FMS-87')
      for (const k of semua)
        console.log(`${k.key.padEnd(8)} ${LABEL_TAHAP[k.tahap].padEnd(20)} ${k.judul}`)
      break
    }
    case 'ambil': {
      if (!key) throw new Error(PAKAI)
      ringkas(await ambilKerja(key))
      console.log(`\nSalinan tiket: kerja/${key}/tiket.md`)
      break
    }
    case 'lihat': {
      if (!key) throw new Error(PAKAI)
      if (sisa.includes('--singkat')) status(key)
      else ringkas(bacaKerja(key))
      break
    }
    case 'tahap': {
      const t = posisi[0] as Tahap
      if (!key || !TAHAP.includes(t))
        throw new Error(`Pakai: bun run kerja tahap KEY <${TAHAP.join('|')}> ["catatan"]`)
      ringkas(setTahap(key, t, posisi.slice(1).join(' ')))
      break
    }
    case 'target': {
      if (!key || !posisi[0]) throw new Error('Pakai: bun run kerja target KEY <berkas.json>')
      const k = setTarget(key, posisi[0])
      console.log(`Target ${key}: ${k.target.layar.length} layar, ${k.target.db.length} query`)
      status(k)
      break
    }
    case 'potret': {
      const f = posisi[0] as Fase
      if (!key || !FASE.includes(f))
        throw new Error('Pakai: bun run kerja potret KEY sebelum|sesudah')
      // Ringkas (R-10.2): progres hanya dengan --rinci; hasil satu baris + yang gagal.
      const k = await potretKerja(key, f, rinci ? (l) => console.log(`  ${l}`) : undefined)
      const p = k.potret[f]
      const gagal = [...(p?.layar ?? []), ...(p?.db ?? [])].filter((x) => x.galat)
      const nL = p?.layar.filter((l) => l.file).length ?? 0
      const nD = p?.db.filter((d) => d.file).length ?? 0
      console.log(
        `${gagal.length ? '×' : '✓'} potret ${f}: ${nL}/${p?.layar.length ?? 0} layar, ${nD}/${p?.db.length ?? 0} query · kerja/${key}/${f}/`,
      )
      for (const g of gagal) console.log(`  × ${g.nama}: ${String(g.galat).split('\n')[0]}`)
      if (gagal.length) process.exitCode = 1
      break
    }
    case 'gerbang': {
      const t = posisi[0]
      if (!key || (t !== 'fokus' && t !== 'ci'))
        throw new Error(
          'Pakai: bun run kerja gerbang KEY fokus|ci [--tes] [--dir worktree] [--rinci]',
        )
      const h = await gerbangKerja(key, t, {
        dir: opsi('dir')[0],
        tes: sisa.includes('--tes'),
        rinci: rinci ? (l) => console.log(l) : undefined,
      })
      console.log(ringkasGerbang(h))
      if (h.hasil === 'gagal') process.exitCode = 1
      break
    }
    case 'catatan': {
      if (!key) throw new Error('Pakai: bun run kerja catatan KEY [brief|akhir] [--render]')
      const k = bacaKerja(key)
      if (sisa.includes('--render')) {
        if (formatDua(k)) {
          console.log(renderLaporanMd(key, laporanLengkap(k)))
          break
        }
        console.log(
          renderCatatan({
            key,
            md: bacaBerkasKerja(key, 'catatan.md'),
            data: dataCatatan(k),
            verifikasi: k.verifikasi,
          }),
        )
        break
      }
      // Bawaan: brief sebelum Diverifikasi, akhir sejak Diverifikasi.
      const saat =
        posisi[0] === 'brief' || posisi[0] === 'akhir'
          ? posisi[0]
          : TAHAP.indexOf(k.tahap) >= TAHAP.indexOf('diverifikasi')
            ? 'akhir'
            : 'brief'
      const p = periksaCatatanKerja(key, saat)
      console.log(ringkasPeriksaCatatan(p, saat))
      if (!p.ok) process.exitCode = 1
      break
    }
    case 'masalah': {
      if (!key || !posisi[0])
        throw new Error('Pakai: bun run kerja masalah KEY "ringkas" [--penyebab "…"]')
      const k = ubahLaporan(
        key,
        (l) => setMasalah(l, posisi.join(' '), opsi('penyebab')[0]).laporan,
        (l) => {
          // Masalah awal kerja lokal = judulnya; menggantinya pertama kali bukan perubahan yang perlu dicatat.
          const lama = bacaKerja(key)
          return lama.masalah && lama.masalah.ringkas !== lama.judul
            ? `Masalah diganti: ${l.masalah?.ringkas.slice(0, 80)}`
            : null
        },
      )
      console.log(`✓ masalah dicatat${k.masalah?.penyebab ? ' (dengan penyebab)' : ''}`)
      status(k)
      break
    }
    case 'temuan': {
      const jenis = opsi('jenis')[0]
      if (!key || !posisi[0] || !jenis)
        throw new Error(
          'Pakai: bun run kerja temuan KEY "teks" --jenis penyebab|sampingan|risiko|data-uji [--judul "≤80"] [--rinci "…" | --rinci-berkas f] [--koreksi n]',
        )
      const berkas = opsi('rinci-berkas')[0]
      const rinci = berkas ? readFileSync(berkas, 'utf8') : opsi('rinci')[0]
      const k = ubahLaporan(key, (l) =>
        tambahTemuan(l, {
          teks: posisi.join(' '),
          jenis,
          rinci,
          judul: opsi('judul')[0],
          koreksi: opsi('koreksi')[0] ? Number(opsi('koreksi')[0]) : undefined,
        }),
      )
      console.log(`✓ temuan #${k.temuan?.at(-1)?.id} (${jenis})`)
      status(k)
      break
    }
    case 'lakukan': {
      if (!key || !posisi[0])
        throw new Error(
          'Pakai: bun run kerja lakukan KEY "teks" [--rencana] [--commit sha] [--koreksi n]',
        )
      const k = ubahLaporan(key, (l) =>
        tambahDilakukan(l, {
          teks: posisi.join(' '),
          rencana: sisa.includes('--rencana'),
          commit: opsi('commit')[0],
          koreksi: opsi('koreksi')[0] ? Number(opsi('koreksi')[0]) : undefined,
        }),
      )
      console.log(
        `✓ dilakukan #${k.dilakukan?.at(-1)?.id}${sisa.includes('--rencana') ? ' (rencana)' : ''}`,
      )
      status(k)
      break
    }
    case 'hasil': {
      if (!key || !posisi[0])
        throw new Error(
          'Pakai: bun run kerja hasil KEY "penyelesaian" [--sementara] [--belum "…"]... [--tabel-berkas f.json]',
        )
      const tb = opsi('tabel-berkas')[0]
      const k = ubahLaporan(
        key,
        (l) =>
          setHasil(l, {
            penyelesaian: posisi.join(' '),
            sementara: sisa.includes('--sementara'),
            belum: opsi('belum'),
            tabel: tb ? bacaTabel(JSON.parse(readFileSync(tb, 'utf8'))) : undefined,
          }),
        (l) => `Hasil ${l.hasil?.sementara ? 'sementara' : 'akhir'} ditulis`,
      )
      console.log(`✓ hasil ${k.hasil?.sementara ? '(sejauh ini)' : '(penyelesaian)'} dicatat`)
      status(k)
      break
    }
    case 'tanya': {
      if (!key || !posisi[0])
        throw new Error('Pakai: bun run kerja tanya KEY "pertanyaan" [--usul "a"]')
      const k = ubahDataCatatan(key, (d) =>
        tambahPertanyaan(d, posisi.join(' '), opsi('usul'), opsi('judul')[0]),
      )
      const p = k.pertanyaan.at(-1)
      console.log(
        `○ pertanyaan #${p?.id} dicatat; dijawab Tams di panel atau: bun run kerja jawab ${key} ${p?.id} "…"`,
      )
      break
    }
    case 'jawab': {
      const no = Number(posisi[0])
      if (!key || !no || !posisi[1])
        throw new Error('Pakai: bun run kerja jawab KEY <no> "jawaban"')
      const k = ubahDataCatatan(key, (d) => jawabPertanyaan(d, no, posisi.slice(1).join(' ')))
      console.log(`✓ #${no} dijawab → keputusan #${k.keputusan.at(-1)?.id}`)
      break
    }
    case 'putuskan': {
      const oleh = opsi('oleh')[0] ?? 'ai'
      if (!key || !posisi[0] || (oleh !== 'ai' && oleh !== 'tams'))
        throw new Error(
          'Pakai: bun run kerja putuskan KEY "keputusan" [--alasan "…"] [--oleh ai|tams] [--judul "≤80"] [--mengganti <id>]',
        )
      // Kerja format 2: keputusan AI selalu beralasan (ditinjau Tams di kartu Keputusan).
      if (oleh === 'ai' && formatDua(bacaKerja(key)) && !opsi('alasan')[0]?.trim())
        throw new Error('Keputusan AI wajib --alasan "…" (kenapa memilih ini)')
      const k = ubahDataCatatan(key, (d) =>
        tambahKeputusan(d, posisi.join(' '), oleh, opsi('alasan')[0], {
          judul: opsi('judul')[0],
          mengganti: opsi('mengganti')[0] ? Number(opsi('mengganti')[0]) : undefined,
        }),
      )
      console.log(
        `✓ keputusan #${k.keputusan.at(-1)?.id} (${oleh === 'ai' ? 'AI — tampil untuk ditinjau' : 'Tams'})${opsi('mengganti')[0] ? ` · menggantikan #${opsi('mengganti')[0]}` : ''}`,
      )
      status(k)
      break
    }
    case 'ringkas': {
      if (!key || !(opsi('masalah')[0] || opsi('diminta')[0] || bacaKerja(key).ringkas))
        throw new Error(
          'Pakai: bun run kerja ringkas KEY --masalah "…" --diminta "…" [--epik "…"] [--pelapor "…"] [--terkait "FMS-262:judul"]...',
        )
      const terkait = opsi('terkait').map((t) => {
        const i = t.indexOf(':')
        return i > 0
          ? { key: t.slice(0, i).trim(), judul: t.slice(i + 1).trim() }
          : { key: t.trim(), judul: '' }
      })
      const k = ringkasKerja(key, {
        masalah: opsi('masalah')[0],
        diminta: opsi('diminta')[0],
        epik: opsi('epik')[0],
        pelapor: opsi('pelapor')[0],
        terkait,
      })
      console.log(`✓ ringkasan tiket dicatat (${k.ringkas?.terkait?.length ?? 0} terkait)`)
      status(k)
      break
    }
    case 'minta-ubah': {
      const titik = posisi[0]
      if (!key || (titik !== 'A' && titik !== 'B') || !posisi[1])
        throw new Error('Pakai: bun run kerja minta-ubah KEY A|B "teks"')
      const k = ubahDataCatatan(key, (d) => tambahMintaUbah(d, posisi.slice(1).join(' '), titik))
      console.log(`○ minta ubah #${k.mintaUbah.at(-1)?.id} dicatat`)
      break
    }
    case 'ubah-selesai': {
      const no = Number(posisi[0])
      if (!key || !no) throw new Error('Pakai: bun run kerja ubah-selesai KEY <no>')
      ubahDataCatatan(key, (d) => selesaikanMintaUbah(d, no))
      console.log(`✓ minta ubah #${no} selesai`)
      break
    }
    case 'staging': {
      const aksi = posisi[0]
      if (!key || !['tambah', 'centang', 'batal'].includes(aksi ?? ''))
        throw new Error(
          'Pakai: bun run kerja staging KEY tambah "teks" | centang <no> | batal <no>',
        )
      const k =
        aksi === 'tambah'
          ? ubahDataCatatan(key, (d) => tambahCekStaging(d, posisi.slice(1).join(' ')))
          : ubahDataCatatan(key, (d) => centangCekStaging(d, Number(posisi[1]), aksi === 'centang'))
      const sel = k.cekStaging.filter((c) => c.selesai).length
      console.log(
        `${sel === k.cekStaging.length ? '✓' : '○'} cek staging ${sel}/${k.cekStaging.length}`,
      )
      break
    }
    case 'tunda':
    case 'aktifkan': {
      if (!key) throw new Error('Pakai: bun run kerja tunda KEY ["alasan"] | aktifkan KEY')
      tundaKerja(key, perintah === 'tunda', posisi.join(' '))
      console.log(
        perintah === 'tunda'
          ? `⏸ ${key} ditunda: tidak muncul di "Butuh kamu"`
          : `✓ ${key} aktif lagi`,
      )
      break
    }
    case 'baru': {
      // Kerja lokal tanpa tiket Qolab: `kerja baru BUG "judul"` → BUG-n di slot chat.
      const awalan = key as AwalanLokal
      const judul = posisi[0]
      if (!AWALAN_LOKAL.includes(awalan) || !judul)
        throw new Error(
          `Pakai: bun run kerja baru <${AWALAN_LOKAL.join('|')}> "judul" [--tanpa-slot]`,
        )
      const { kerja, langkah } = buatKerjaLokal(awalan, judul, {
        tempat: !sisa.includes('--tanpa-slot'),
      })
      console.log(`✓ ${kerja.key} · ${kerja.judul}`)
      if (kerja.slot) console.log(`  slot ${kerja.slot} (chat) · branch ${kerja.branch}`)
      for (const l of langkah) console.log(`  · ${l}`)
      break
    }
    case 'slot': {
      const n = Number(posisi[0])
      if (!key || ![1, 2, 3].includes(n)) throw new Error('Pakai: bun run kerja slot KEY <1|2|3>')
      const { langkah } = tempatkanDiSlot(key, n as NomorSlot)
      console.log(`✓ ${key} di slot ${n}`)
      for (const l of langkah) console.log(`  · ${l}`)
      break
    }
    case 'antre': {
      // Tanpa --slot: antre global (Tams menempatkan sendiri). Dengan --slot n: antre di slot n,
      // naik otomatis setelah kerja aktif slot itu di-push.
      if (!key) throw new Error('Pakai: bun run kerja antre KEY [--slot <1|2|3>]')
      const n = opsi('slot')[0] ? Number(opsi('slot')[0]) : undefined
      if (n !== undefined && ![1, 2, 3].includes(n)) throw new Error('--slot harus 1, 2, atau 3')
      const k = antrekanKerja(key, n ? { slot: n } : {})
      if (n) {
        const urutan = antreanSlot(daftarKerja(), n).findIndex((x) => x.key === key) + 1
        console.log(`⏸ ${key} masuk antrean slot ${n} (urutan ${urutan})`)
        if (!pemakaiSlot().get(n)?.length)
          console.log(`  ! slot ${n} sedang kosong: mulai dengan "kerja antre-mulai ${n}"`)
      } else console.log(`⏸ ${k.key} masuk antrean global`)
      break
    }
    case 'antre-urut': {
      const arah = posisi[0]
      if (!key || (arah !== 'naik' && arah !== 'turun'))
        throw new Error('Pakai: bun run kerja antre-urut KEY naik|turun')
      aturUrutAntre(key, arah)
      const k = bacaKerja(key)
      const urutan = antreanSlot(daftarKerja(), slotAntre(k)).findIndex((x) => x.key === key) + 1
      console.log(
        `✓ ${key} ${arah}: urutan ${urutan} di antrean ${slotAntre(k) === 'global' ? 'global' : `slot ${slotAntre(k)}`}`,
      )
      break
    }
    case 'antre-pindah': {
      const ke = posisi[0]
      if (!key || !ke || (ke !== 'global' && ![1, 2, 3].includes(Number(ke))))
        throw new Error('Pakai: bun run kerja antre-pindah KEY <1|2|3|global>')
      pindahAntre(key, ke === 'global' ? 'global' : Number(ke))
      console.log(`✓ ${key} dipindah ke antrean ${ke === 'global' ? 'global' : `slot ${ke}`}`)
      break
    }
    case 'antre-mulai': {
      // Dijalankan otomatis (proses terpisah) setelah push; juga bisa manual bila slot kosong.
      const n = Number(key)
      if (![1, 2, 3].includes(n))
        throw new Error('Pakai: bun run kerja antre-mulai <1|2|3> [--pelepas KEY,KEY]')
      const h = await jalankanAntreanSlot(
        n as NomorSlot,
        (opsi('pelepas')[0] ?? '').split(',').filter(Boolean),
      )
      for (const d of h.dilewati) console.log(`↷ ${d.key} dilewati: ${d.alasan}`)
      if (h.ditempatkan)
        console.log(`✓ ${h.ditempatkan} ditempatkan di slot ${n} (DB tidak di-reset)`)
      if (h.gagal) console.log(`× ${h.gagal.key} gagal ditempatkan: ${h.gagal.alasan}`)
      for (const t of h.tertahan ?? [])
        console.log(`⏸ ${t.key} menunggu prasyarat: ${t.belum.join(', ')}`)
      if (!h.ditempatkan && !h.gagal && !h.tertahan?.length)
        console.log(`antrean slot ${n} kosong atau slot masih terpakai`)
      break
    }
    case 'integrasi': {
      // Slot integrasi: `key` di sini = subperintah (mulai|masuk|tahan|lanjut|lihat).
      const sub = key
      const tulisLangkah = (l: string[]) => {
        for (const x of l) console.log(`  · ${x}`)
      }
      if (sub === 'mulai') {
        const n = opsi('slot')[0] ? Number(opsi('slot')[0]) : SLOT_CHAT
        if (![1, 2, 3].includes(n)) throw new Error('--slot harus 1, 2, atau 3')
        const r = mulaiIntegrasi(posisi[0], n as NomorSlot)
        console.log(`✓ integrasi ${r.gabungan.branch} di slot ${n}`)
        tulisLangkah(r.langkah)
      } else if (sub === 'masuk') {
        if (!posisi[0]) throw new Error('Pakai: bun run kerja integrasi masuk KEY')
        const r = integrasikan(posisi[0])
        console.log(`✓ ${posisi[0]} masuk integrasi ${r.gabungan.branch}`)
        tulisLangkah(r.langkah)
      } else if (sub === 'tahan') {
        const g = tahanIntegrasi(posisi.join(' ') || undefined)
        console.log(
          `⏸ integrasi ${g.branch} ditahan: slot ${g.diSlot} boleh dipinjam (kerja baru / kerja slot KEY ${g.diSlot})`,
        )
      } else if (sub === 'lanjut') {
        const r = lanjutIntegrasi()
        console.log(`✓ integrasi ${r.gabungan.branch} berjalan lagi`)
        tulisLangkah(r.langkah)
      } else if (sub === 'lihat' || !sub) {
        const g = integrasiAktif()
        if (!g) {
          console.log(
            'Integrasi belum aktif. Mulai: bun run kerja integrasi mulai [branch] [--slot 3]',
          )
          break
        }
        console.log(
          `Integrasi ${g.branch} · slot ${g.diSlot}${g.ditahan ? ` · ⏸ ditahan (${g.ditahan.alasan})` : ''}`,
        )
        for (const t of g.tiket)
          console.log(
            `  ${t.status === 'tergabung' ? '✓' : t.status === 'konflik' ? '×' : '○'} ${t.key} ${t.status}${t.konflik ? `: ${t.konflik.join(', ')}` : ''}`,
          )
        console.log(`  ${langkahGabungan(g).alasan}`)
      } else
        throw new Error(
          'Pakai: bun run kerja integrasi <mulai [branch] [--slot n]|masuk KEY|tahan ["alasan"]|lanjut|lihat>',
        )
      break
    }
    case 'gabung': {
      // Gabungkan untuk MR (K20). Tidak ada aksi push tanpa perintah `gabung push` yang eksplisit.
      const [x, ...a] = [...posisi]
      const tampil = (g: NonNullable<ReturnType<typeof keadaanGabungan>['gabungan']>) => {
        console.log(`Gabungan ${g.branch} (dari ${g.base.slice(0, 8)})`)
        for (const t of g.tiket)
          console.log(
            `  ${t.key} · ${t.status}${t.konflik?.length ? ` · konflik: ${t.konflik.join(', ')}` : ''}`,
          )
        console.log(`  Langkah: ${langkahGabungan(g).alasan}`)
      }
      if (x === 'calon') {
        const c = calonGabungKerja()
        if (!c.length) console.log('(tidak ada tiket yang siap digabung)')
        for (const k of c)
          console.log(`${k.key} · ${k.judul} · ${k.branch} · ${k.commit.length} commit`)
      } else if (x === 'buat') {
        const kunci = a.filter((v) => /^[A-Z]+-\d+$/.test(v))
        const nama =
          a.find((v) => !/^[A-Z]+-\d+$/.test(v)) ??
          namaGabunganBawaan(new Date().toISOString().slice(0, 10))
        tampil(buatGabungan(nama, kunci))
      } else if (x === 'lanjut') tampil(lanjutGabungan())
      else if (x === 'keluarkan') {
        if (!a[0]) throw new Error('Pakai: bun run kerja gabung keluarkan KEY')
        tampil(keluarkanDariGabungan(a[0]))
      } else if (x === 'batal') {
        batalkanGabungan()
        console.log('✓ gabungan dibatalkan')
      } else if (x === 'gerbang') {
        const g = await gerbangGabungan()
        if (g.gerbangCi) console.log(ringkasGerbang(g.gerbangCi))
      } else if (x === 'push') {
        const g = pushGabungan()
        console.log(
          `✓ ${g.branch} di-push (${g.push?.head.slice(0, 8)}); buat MR di GitLab lalu: kerja gabung mr <url>`,
        )
      } else if (x === 'mr') {
        if (!a[0]) throw new Error('Pakai: bun run kerja gabung mr <url>')
        simpanLinkMrGabungan(a[0])
        console.log('✓ link MR gabungan disimpan di semua tiket tergabung')
      } else if (x === 'lihat') {
        const d = keadaanGabungan()
        if (!d.gabungan) console.log('Tidak ada gabungan aktif')
        else {
          tampil(d.gabungan)
          if ('mr' in d && d.mr) console.log(`\n${d.mr.judul}\n\n${d.mr.isi}`)
        }
      } else
        throw new Error(
          'Pakai: bun run kerja gabung <calon|buat [branch] KEY...|lanjut|keluarkan KEY|batal|gerbang|push|mr <url>|lihat>',
        )
      break
    }
    case 'migrasi': {
      // Migrasi DB slot tiket (deploy + rls + generate), lalu restart server slot agar Prisma
      // client segar. Hanya DB slot tiket itu; `prisma migrate deploy` langsung tetap dilarang.
      if (!key) throw new Error('Pakai: bun run kerja migrasi KEY')
      const s = slotKerja(bacaKerja(key))
      if (!s) throw new Error(`${key} tidak punya slot`)
      for (const l of migrasiSlot(s)) console.log(`  · ${l}`)
      nyalakanSlot(s)
      console.log(`✓ DB slot ${s.n} dimigrasi; server slot dinyalakan ulang`)
      break
    }
    case 'lepas': {
      if (!key) throw new Error('Pakai: bun run kerja lepas KEY')
      lepasSlotKerja(key)
      console.log(`✓ slot ${key} dilepas`)
      break
    }
    case 'workspace': {
      const pemakai = pemakaiSlot()
      for (const d of semuaSlot()) {
        const k = keadaanSlot(d)
        const p = pemakai.get(d.n) ?? []
        console.log(
          `slot ${d.n}${d.n === SLOT_CHAT ? ' (chat)' : ''}: ${p.length ? p.map((x) => x.key).join(', ') : 'kosong'} · ${k.branch ?? `detached ${k.head ?? '-'}`}${k.bersih ? '' : ' (kotor)'} · API :${d.portApi} ${k.api ? '●' : '○'} · web :${d.portWeb} ${k.web ? '●' : '○'} · DB ${k.dbUkuran ?? '-'}`,
        )
        for (const [i, x] of antreanSlot(daftarKerja(), d.n).entries())
          console.log(
            `    ${i + 1}. berikutnya: ${x.key} · ${x.judul}${x.ditunda ? ' (ditunda)' : ''}`,
          )
      }
      const global = daftarKerja().filter(
        (x) => x.antre && x.antre.slot === undefined && !x.slot && x.tahap !== 'selesai',
      )
      if (global.length) console.log(`antre global: ${global.map((x) => x.key).join(', ')}`)
      const km = bacaKomputer(semuaSlot().map((d) => [`Slot ${d.n}`, d.worktree]))
      console.log(
        `komputer: beban ${km.cpu.beban.toFixed(1)}/${km.cpu.core} · memori bebas ${km.memori.bebasPersen ?? '?'}% · disk sisa ${Math.round(km.disk.sisaGiB)} GiB`,
      )
      for (const w of km.peringatan) console.log(`  ! ${w.teks} → ${w.saran}`)
      break
    }
    case 'panen': {
      if (!key) throw new Error('Pakai: bun run kerja panen KEY [--modul fleet] [--tulis]')
      const tulis = sisa.includes('--tulis')
      const h = panenKerja(key, { modul: opsi('modul')[0], tulis })
      if (!tulis) {
        console.log(
          `PRATINJAU (belum ditulis) → fleetify-ops/${h.rel} · ${h.baru ? 'berkas baru' : h.berubah ? 'berubah' : 'tidak berubah'}\n`,
        )
        console.log(h.isi)
        break
      }
      console.log(
        `${h.cek?.ok ? '✓' : '×'} dipanen → fleetify-ops/${h.rel} (modul ${h.modul}) · check-v2 ${h.cek?.ok ? 'lulus' : 'GAGAL'}`,
      )
      if (!h.cek?.ok) {
        console.log(h.cek?.keluaran)
        process.exitCode = 1
      }
      break
    }
    case 'metrik': {
      const jam = (ms: number) =>
        ms >= 86_400_000
          ? `${(ms / 86_400_000).toFixed(1)} hari`
          : `${(ms / 3_600_000).toFixed(1)} jam`
      const ribu = (n: number) => `${Math.round(n / 1000)}k`
      for (const m of semuaMetrik().filter((x) => !key || x.key === key)) {
        const t = m.token
        console.log(
          `${m.key.padEnd(8)} ${LABEL_TAHAP[m.tahap].padEnd(17)} total ${jam(m.totalMs).padStart(9)} · mundur ${m.kerjaUlang.tahapMundur} · minta ubah ${m.kerjaUlang.mintaUbah}${m.kerjaUlang.gerbangCiGagal ? ' · CI gagal' : ''} · token ${t ? `in ${ribu(t.input)} out ${ribu(t.output)} cache ${ribu(t.cacheBaca + t.cacheTulis)}` : '–'}`,
        )
      }
      break
    }
    case 'biaya': {
      // bun run kerja biaya KEY  ·  bun run kerja biaya --sprint 2026-12-01 2026-12-04
      const harga = bacaHarga()
      if (key === '--sprint') {
        if (!sisa[0] || !sisa[1])
          throw new Error('Pakai: bun run kerja biaya --sprint <dari> <sampai> (YYYY-MM-DD)')
        console.log(teksBiayaSprint(rincianSprint(sisa[0], sisa[1]), harga).join('\n'))
        break
      }
      if (!key)
        throw new Error(
          'Pakai: bun run kerja biaya KEY  |  bun run kerja biaya --sprint <dari> <sampai>',
        )
      const r = rincianTiket(bacaKerja(key), (t) => LABEL_TAHAP[t])
      if (!r) throw new Error(`${key}: belum punya sesi Claude atau transkripnya tidak ditemukan`)
      console.log(teksBiayaTiket(r, harga).join('\n'))
      break
    }
    case 'kesehatan': {
      const k = key ? bacaKerja(key) : null
      const commitKerja = k ? (k.commit.at(-1) ?? null) : null
      const h = await denganSlot(k ? slotKerja(k) : null, () => periksaKesehatan({ commitKerja }))
      console.log(ringkasKesehatan(h))
      if (h.cek.some((c) => c.hasil === 'gagal')) process.exitCode = 1
      break
    }
    case 'cek': {
      const hasil = posisi[0] as HasilCek
      if (!key || !HASIL_CEK.includes(hasil) || !posisi[1])
        throw new Error(
          `Pakai: bun run kerja cek KEY <${HASIL_CEK.join('|')}> "kriteria" ["bukti"] [--ringkas "≤60 char"] [--alasan "…"]`,
        )
      status(
        cekKerja(key, posisi[1], hasil, posisi.slice(2).join(' '), {
          ringkas: opsi('ringkas')[0],
          alasan: opsi('alasan')[0],
        }),
      )
      break
    }
    case 'catat-banyak': {
      // Satu pemanggilan = beberapa catatan berurutan; berkas JSON atau `-` (stdin). Gagal = tidak ada yang diterapkan.
      const sumber = posisi[0]
      if (!key || !sumber)
        throw new Error(
          'Pakai: bun run kerja catat-banyak KEY <berkas.json|-> (array {jenis: lakukan|temuan|putuskan|masalah|cek, ...})',
        )
      const mentah = sumber === '-' ? await Bun.stdin.text() : readFileSync(sumber, 'utf8')
      let json: unknown
      try {
        json = JSON.parse(mentah)
      } catch (e) {
        throw new Error(`catat-banyak: JSON tidak sah (${(e as Error).message})`)
      }
      const r = catatBanyak(key, json)
      console.log(`✓ ${r.jumlah} catatan diterapkan`)
      status(r.kerja)
      break
    }
    case 'catat': {
      if (!key)
        throw new Error('Pakai: bun run kerja catat KEY [--skenario s] [--branch b] [--commit c]')
      status(
        catatKerja(key, {
          branch: opsi('branch')[0],
          commit: opsi('commit'),
          skenario: opsi('skenario'),
          worktree: opsi('worktree')[0],
        }),
      )
      break
    }
    case 'qolab':
    case 'plane': {
      const jenis = posisi[0]
      if (!key || !['komentar', 'status'].includes(jenis ?? ''))
        throw new Error(
          'Pakai: bun run kerja qolab KEY komentar ["catatan"] | status "<nama>"  [--ya]',
        )
      const arg = posisi.slice(1).join(' ')
      if (jenis === 'status' && !arg) throw new Error('Sebutkan nama status, mis. "Done"')
      if (!ya) {
        console.log(
          'PRATINJAU (belum dikirim). Menulis ke Qolab terlihat oleh tim; ulangi dengan --ya setelah dikonfirmasi.\n',
        )
        if (jenis === 'komentar') console.log(komentarHtml(bacaKerja(key), arg))
        else console.log(`Pindahkan ${key} dari "${bacaKerja(key).plane.status}" ke "${arg}"`)
        break
      }
      const k =
        jenis === 'komentar' ? await komentarKePlane(key, arg) : await statusKePlane(key, arg)
      console.log(
        jenis === 'komentar' ? `Komentar terkirim ke ${key}` : `Status ${key}: ${k.plane.status}`,
      )
      break
    }
    default:
      console.log(PAKAI)
      process.exitCode = perintah ? 1 : 0
  }
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
} finally {
  if (perintah === 'potret') await closeSharedBrowser()
}
