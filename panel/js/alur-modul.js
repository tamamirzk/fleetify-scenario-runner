// Halaman alur modul sebagai fungsi murni: pohon alur (alur lurus = batang, cabang menempel di
// langkah beloknya) dan matriks tiket ↔ bukti. Data: GET /api/scenarios (alur, tiket), GET /api/galeri
// (status per langkah + kriteria tiket). Struktur belokan dari field `alur` di skenario.
import { LABEL_CHAPTER } from './galeri.js'
import { esc } from './komponen.js'
import { buktiKriteria, uraiBukti } from './tonton.js'

/** Lebar satu langkah di pohon (px): simpul 30 + sambungan 18. Dipakai juga untuk offset cabang. */
export const LEBAR_LANGKAH = 48

/**
 * Pohon satu modul. `batang` = alur lurus (null bila belum ada), `cabang` = skenario belok urut
 * langkah beloknya (hanya yang `dari`-nya ada di modul ini; yatim dilaporkan di `lepas`),
 * `lepas` = skenario tanpa alur. Skenario tidak valid tidak ikut.
 */
export function susunPohon(files) {
  const valid = files.filter((f) => f.valid)
  const batang = valid.find((f) => f.alur?.jenis === 'lurus') ?? null
  const cabang = valid
    .filter((f) => f.alur?.jenis === 'belok' && batang && f.alur.dari === batang.slug)
    .map((f) => ({ f, langkah: f.alur.langkah }))
    .sort((a, b) => a.langkah - b.langkah || a.f.slug.localeCompare(b.f.slug))
  const dipakai = new Set([batang?.slug, ...cabang.map((c) => c.f.slug)])
  const lepas = valid
    .filter((f) => !dipakai.has(f.slug))
    .sort((a, b) => a.slug.localeCompare(b.slug))
  return { batang, cabang, lepas }
}

/** Kunci tiket yang dirujuk skenario modul (tiket + membuktikan), urut. */
export function tiketModul(files, jalan = {}) {
  const k = new Set()
  for (const f of files) {
    for (const t of f.tiket ?? []) k.add(t.key)
    for (const l of jalan[f.slug]?.langkah ?? [])
      for (const m of l.membuktikan ?? []) {
        const u = uraiBukti(m)
        if (u) k.add(u.key)
      }
  }
  return [...k].sort()
}

/**
 * Matriks tiket ↔ bukti. Tiap kriteria (dari kerja.json; nomor tambahan yang hanya dirujuk
 * `membuktikan` ikut) memuat daftar pembukti { slug, n, status }. `cakupan` = kriteria berbukti / total.
 */
export function susunMatriks(files, jalan = {}, info = {}) {
  const keys = tiketModul(files, jalan)
  let berbukti = 0
  let total = 0
  const baris = keys.map((key) => {
    const bukti = new Map()
    for (const f of files)
      for (const [no, ns] of buktiKriteria(key, jalan[f.slug]?.langkah ?? [])) {
        const l = jalan[f.slug]?.langkah ?? []
        bukti.set(no, [
          ...(bukti.get(no) ?? []),
          ...ns.map((n) => ({
            slug: f.slug,
            n,
            status: l.find((x) => x.n === n)?.status ?? 'belum',
          })),
        ])
      }
    const kr = info[key]?.kriteria ?? []
    const nomor = [...new Set([...kr.map((k) => k.no), ...bukti.keys()])].sort((a, b) => a - b)
    const kriteria = nomor.map((no) => ({
      no,
      teks: kr.find((k) => k.no === no)?.kriteria ?? null,
      bukti: bukti.get(no) ?? [],
    }))
    total += kriteria.length
    berbukti += kriteria.filter((k) => k.bukti.length).length
    return {
      key,
      judul: info[key]?.judul ?? null,
      adaKerja: !!info[key]?.ada_kerja,
      kriteria,
    }
  })
  return { baris, cakupan: { berbukti, total } }
}

/** Tanda status satu kriteria dari bukti-buktinya: × gagal, ◆ tiruan, ○ belum, ✓ semua lulus, — tanpa bukti. */
export function tandaKriteria(bukti) {
  if (!bukti?.length) return { tanda: '—', kelas: 'tanpa', label: 'tidak ada bukti' }
  const st = bukti.map((b) => b.status)
  if (st.includes('gagal')) return { tanda: '×', kelas: 'gagal', label: 'ada bukti gagal' }
  if (st.includes('tiruan'))
    return { tanda: '◆', kelas: 'tiruan', label: 'dibuktikan dengan tiruan' }
  if (st.some((x) => x !== 'lulus'))
    return { tanda: '○', kelas: 'belum', label: 'bukti belum dijalankan' }
  return { tanda: '✓', kelas: 'lulus', label: 'terbukti lulus' }
}

const simpul = (slug, l) =>
  `<button type="button" class="am-simpul st-${l.status}" data-simpul="${esc(slug)}" data-n="${l.n}" aria-label="${esc(slug)} langkah ${l.n}: ${esc(LABEL_CHAPTER[l.status])}" title="${l.n}. ${esc(l.judul)}">${l.tiruan && l.status !== 'belum' && l.status !== 'gagal' ? '◆' : l.n}</button>`

/** Satu baris pohon: simpul bernomor tersambung; `offset` = jumlah langkah batang sebelum cabang menempel. */
function barisPohon(f, jalan, { offset = 0, belok = false } = {}) {
  const l = jalan[f.slug]?.langkah ?? []
  const h = f.hasil?.status ?? 'belum'
  const simpuls = l.length
    ? l.map((x) => simpul(f.slug, x)).join('<span class="am-sambung" aria-hidden="true"></span>')
    : '<span class="dim">tidak ada langkah</span>'
  return `<div class="am-baris${belok ? ' cabang' : ''}">
    ${belok ? `<span class="am-jarak" style="width:${offset * LEBAR_LANGKAH}px" aria-hidden="true"></span><span class="am-siku" aria-hidden="true">↳</span>` : ''}
    <span class="am-rantai">${simpuls}</span>
    <span class="am-label"><a class="mono" href="#/tonton/${esc(f.slug)}" title="${esc(f.slug)}">${esc(f.slug)}</a><span class="dim" title="${esc(f.title ?? '')}">${esc(f.title ?? '')}</span><span class="am-st ${h}">${h === 'belum' ? 'belum dijalankan' : h}</span></span></div>`
}

/** Pohon alur modul. */
export function pohonAlur(files, jalan = {}) {
  const { batang, cabang, lepas } = susunPohon(files)
  if (!batang && !lepas.length)
    return '<div class="empty">Modul ini belum punya skenario valid.</div>'
  const rows = [
    batang ? barisPohon(batang, jalan) : '',
    ...cabang.map(({ f, langkah }) => barisPohon(f, jalan, { offset: langkah, belok: true })),
  ].join('')
  const bukanAlur = lepas.length
    ? `<div class="am-lepas"><b>Skenario lepas</b> <span class="dim">(tanpa kedudukan di alur)</span>${lepas.map((f) => barisPohon(f, jalan)).join('')}</div>`
    : ''
  const catat = !batang
    ? '<p class="dim">Modul ini belum punya alur lurus; semua skenario ditampilkan sebagai skenario lepas.</p>'
    : ''
  return `${catat}<div class="am-pohon">${rows}</div>${bukanAlur}`
}

/** Matriks tiket ↔ bukti (kolom kanan halaman modul). */
export function matriksTiket(m) {
  if (!m.baris.length) return '<p class="dim">Tidak ada skenario modul ini yang menaut tiket.</p>'
  return m.baris
    .map(
      (
        b,
      ) => `<div class="am-tk"><div class="am-tk-hd">${b.adaKerja ? `<a class="tn-kode mono w1" href="#/kerja/${esc(b.key)}">${esc(b.key)} ›</a>` : `<span class="tn-kode mono w1">${esc(b.key)}</span>`}<span class="dim">${esc(b.judul ?? (b.adaKerja ? '' : 'kriteria tidak diketahui (kerja.json tidak ada)'))}</span></div>
      ${
        b.kriteria.length
          ? `<ul class="am-kr">${b.kriteria
              .map((k) => {
                const t = tandaKriteria(k.bukti)
                return `<li><span class="am-tanda ${t.kelas}" title="${esc(t.label)}" role="img" aria-label="${esc(t.label)}">${t.tanda}</span><span class="mono dim">#${k.no}</span><span class="am-kr-teks">${esc(k.teks ?? '(tidak tercatat di kerja.json)')}</span><span class="am-kr-bukti">${
                  k.bukti.length
                    ? k.bukti
                        .map(
                          (x) =>
                            `<a class="am-bk st-${x.status} mono" href="#/tonton/${esc(x.slug)}" title="${esc(x.slug)} langkah ${x.n}">${esc(x.slug.length > 18 ? `${x.slug.slice(0, 17)}…` : x.slug)}·${x.n}</a>`,
                        )
                        .join('')
                    : '<span class="warn-t">tidak ada bukti</span>'
                }</span></li>`
              })
              .join('')}</ul>`
          : '<p class="dim">Tidak ada kriteria tercatat.</p>'
      }</div>`,
    )
    .join('')
}

/** Panel detail simpul terpilih (screenshot, langkah, kriteria yang dibuktikan). */
export function detailSimpul(f, n, jalan = {}) {
  const j = jalan[f?.slug]
  const l = j?.langkah?.find((x) => x.n === n)
  if (!f || !l) return '<p class="dim">Klik simpul bernomor untuk melihat langkah.</p>'
  const img =
    j.run_id && l.shot
      ? `<img class="am-img" loading="lazy" alt="" src="/runs/${esc(j.run_id)}/${esc(l.shot)}">`
      : '<span class="am-noimg dim">belum ada screenshot</span>'
  return `<div class="am-det-hd"><span class="mono dim">${esc(f.slug)} · langkah ${l.n}</span><span class="am-st ${l.status === 'belum' ? 'belum' : l.status}">${esc(LABEL_CHAPTER[l.status])}</span></div>
    <b>${esc(l.judul)}</b>
    <span class="dim">Membuktikan: ${l.membuktikan.length ? esc(l.membuktikan.join(', ')) : 'langkah pendukung'}</span>
    ${img}<a href="#/tonton/${esc(f.slug)}${j.run_id ? `/${esc(j.run_id.split('/')[1])}/${l.n}` : ''}">Tonton langkah ini ›</a>`
}
