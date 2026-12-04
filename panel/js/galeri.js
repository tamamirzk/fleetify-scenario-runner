// Galeri skenario (pola YouTube) sebagai fungsi murni: kartu per skenario dikelompokkan per modul,
// thumbnail dari screenshot langkah kunci jalan terakhir, SATU badge status hasil, bilah chapter
// berwarna per langkah, kotak cari + chip saringan. Data: GET /api/scenarios (+ `hasil`) dan GET /api/galeri.
import { esc } from './komponen.js'

export const LABEL_HASIL = {
  lulus: 'Lulus',
  gagal: 'Gagal',
  basi: 'Basi',
  belum: 'Belum dijalankan',
}
export const IKON_HASIL = { lulus: '✓', gagal: '×', basi: '◌', belum: '○' }
export const LABEL_CHAPTER = {
  lulus: 'lulus',
  gagal: 'gagal',
  tiruan: 'tiruan',
  belum: 'belum dijalankan',
}

/** Chip saringan galeri: kunci → label. `semua` = tanpa saringan. */
export const CHIP_SARING = [
  ['semua', 'Semua'],
  ['gagal', 'Gagal'],
  ['basi', 'Basi'],
  ['tiruan', 'Ada tiruan'],
  ['belum', 'Belum dijalankan'],
  ['lulus', 'Lulus'],
]

/** Status hasil kartu; skenario tidak valid dianggap belum (tidak bisa dijalankan). */
export const statusHasil = (f) => f?.hasil?.status ?? 'belum'

/** Cocok dengan chip saringan? "tiruan" lintas status (jumlah langkah tiruan > 0). */
export function cocokChip(f, chip) {
  if (!chip || chip === 'semua') return true
  if (chip === 'tiruan') return (f.hasil?.tiruan ?? 0) > 0
  return statusHasil(f) === chip
}

/** Jumlah kartu per chip (sesudah modul + pencarian, sebelum saringan chip). */
export function hitungChip(files) {
  const out = {}
  for (const [k] of CHIP_SARING) out[k] = files.filter((f) => cocokChip(f, k)).length
  return out
}

/** Cari di slug, judul, tiket, dan judul langkah (jalan dari /api/galeri). */
export function cocokCari(f, q, jalan = {}) {
  const c = String(q ?? '')
    .trim()
    .toLowerCase()
  if (!c) return true
  const langkah = (jalan[f.slug]?.langkah ?? []).map((l) => l.judul)
  return [f.slug, f.title, ...(f.tiket ?? []).map((t) => t.key), ...langkah].some((x) =>
    String(x ?? '')
      .toLowerCase()
      .includes(c),
  )
}

/** Skenario dalam satu modul (atau semua) yang lolos pencarian; chip diterapkan terpisah. */
export function saringGaleri(files, { modul = null, q = '', jalan = {} } = {}) {
  return files.filter((f) => (!modul || f.task === modul) && cocokCari(f, q, jalan))
}

const tglJam = (iso) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

/** Satu baris keterangan kartu: kapan, mengapa gagal/basi, jumlah tiruan. */
export function metaKartu(f) {
  if (!f.valid) return `Skema tidak valid: ${esc(f.masalah?.[0]?.message ?? '')}`
  const h = f.hasil ?? {}
  const tir = h.tiruan ? ` · <span class="gl-tir">◆ ${h.tiruan} tiruan</span>` : ''
  const w = tglJam(h.waktu)
  if (h.status === 'belum') return `Belum pernah dijalankan${tir}`
  if (h.status === 'gagal')
    return `Gagal ${esc(w)}${h.alasan ? ` · ${esc(ringkasAlasan(h.alasan))}` : ''}${tir}`
  if (h.status === 'basi') return `Lulus ${esc(w)} · ${esc(h.alasan ?? 'basi')}${tir}`
  return `Lulus ${esc(w)}${tir}`
}

/** Alasan panjang dipotong satu baris pendek. */
export function ringkasAlasan(a, maks = 90) {
  const t = String(a ?? '')
    .split('\n')[0]
    .trim()
  return t.length > maks ? `${t.slice(0, maks - 1)}…` : t
}

/** Bilah chapter: satu segmen per langkah, warna menurut status langkah jalan terakhir. */
export function bilahBab(langkah, jumlah = 0) {
  const n = langkah?.length ? langkah : Array.from({ length: jumlah }, () => ({ status: 'belum' }))
  return `<span class="gl-bab" aria-hidden="true">${n.map((l) => `<span class="bab-${l.status}" title="${l.n ? `Langkah ${l.n}: ` : ''}${esc(LABEL_CHAPTER[l.status] ?? l.status)}"></span>`).join('')}</span>`
}

/** Chip tiket kartu: paling banyak `maks` kunci, sisanya "+N". */
export function ringkasChip(kunci, maks = 3) {
  const k = kunci ?? []
  return { tampil: k.slice(0, maks), sisa: Math.max(0, k.length - maks), semua: k }
}

/** Alasan placeholder thumbnail: skenario tak valid, belum dijalankan, atau jalan tanpa screenshot. */
export function alasanTanpaThumb(f, jalan) {
  if (f && f.valid === false) return 'Skema tidak valid'
  if (!jalan?.run_id) return 'Belum dijalankan'
  return 'Tanpa tangkapan layar'
}

/** Thumbnail: screenshot langkah kunci; tanpa itu → placeholder ikon + alasan. */
export function thumbnail(jalan, f) {
  if (jalan?.run_id && jalan.thumb)
    return `<img class="gl-img" loading="lazy" alt="" src="/runs/${esc(jalan.run_id)}/${esc(jalan.thumb)}">`
  return `<span class="gl-kosong"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9.5 5 2.5-5 2.5z"/></svg><span>${esc(alasanTanpaThumb(f, jalan))}</span></span>`
}

/** Kartu: thumbnail + badge hasil + bilah chapter; judul, meta, tiket. Klik → halaman tonton. */
export function kartuGaleri(f, jalan) {
  const st = statusHasil(f)
  const j = jalan?.[f.slug]
  const tiket = (f.tiket ?? []).map((t) => t.key)
  const belok = f.alur?.jenis === 'belok' ? `↳ belok di langkah ${f.alur.langkah}` : ''
  const chip = ringkasChip(tiket)
  const chipHtml = chip.tampil.map((k) => `<span class="gl-chip-tiket">${esc(k)}</span>`).join('')
  const sisaHtml = chip.sisa
    ? `<span class="gl-chip-tiket sisa" title="${esc(chip.semua.slice(3).join(', '))}">+${chip.sisa}</span>`
    : ''
  const lepas = belok
  const aria = `${f.title ?? f.slug}, ${LABEL_HASIL[st]}`
  return `<a class="gl-kartu" href="#/tonton/${esc(f.slug)}" data-slug="${esc(f.slug)}" aria-label="${esc(aria)}">
    <span class="gl-thumb st-${st}">${thumbnail(j, f)}
      <span class="gl-badge ${st}">${IKON_HASIL[st]} ${LABEL_HASIL[st]}</span>
      <span class="gl-jml mono">${f.langkah ?? 0} langkah</span>
      ${bilahBab(j?.langkah, f.langkah ?? 0)}</span>
    <span class="gl-teks"><b class="gl-judul">${esc(f.title ?? f.slug)}</b>
      <span class="gl-meta">${metaKartu(f)}</span>
      ${lepas || chipHtml ? `<span class="gl-tiket mono">${lepas ? `<span>${esc(lepas)}</span>` : ''}${chipHtml}${sisaHtml}</span>` : ''}</span></a>`
}

/** Ringkasan satu baris di judul modul: "6 skenario · ✓ 2 · × 1 · ◌ 1 · ○ 2". */
export function ringkasModul(files) {
  const n = (s) => files.filter((f) => statusHasil(f) === s).length
  const bagian = ['lulus', 'gagal', 'basi', 'belum']
    .filter((s) => n(s))
    .map((s) => `${IKON_HASIL[s]} ${n(s)}`)
  return `${files.length} skenario${bagian.length ? ` · ${bagian.join(' · ')}` : ''}`
}

/** Kelompok per modul (urutan project); tiap kelompok = judul + tautan alur + grid kartu. */
export function bagianModul(kelompok, jalan) {
  if (!kelompok.length)
    return '<div class="empty">Tidak ada skenario yang cocok dengan saringan.</div>'
  return kelompok
    .map(
      ({ modul, files }) => `<section class="gl-modul" aria-label="Modul ${esc(modul.nama)}">
      <div class="gl-modul-hd"><h2>${esc(modul.nama)}</h2><span class="dim">${esc(ringkasModul(files))}</span>
        <a class="gl-alur-tautan" href="#/modul/${esc(modul.id)}/alur">Lihat alur modul ›</a></div>
      <div class="gl-grid">${files.map((f) => kartuGaleri(f, jalan)).join('')}</div></section>`,
    )
    .join('')
}

/** Kotak cari + chip saringan (hitungan menurut modul + pencarian aktif). */
export function barSaring({ q = '', chip = 'semua', hitung }) {
  return `<div class="gl-bar"><label class="gl-cari"><span class="sr">Cari skenario, tiket, atau langkah</span>
      <input id="gl-q" type="search" placeholder="Cari skenario, tiket, atau langkah" autocomplete="off" value="${esc(q)}"></label>
    <div class="gl-chips" role="group" aria-label="Saring hasil">${CHIP_SARING.map(
      ([k, l]) =>
        `<button type="button" class="gl-chip" data-chip="${k}" aria-pressed="${chip === k}">${l} <span class="n">${hitung?.[k] ?? 0}</span></button>`,
    ).join('')}</div></div>`
}
