// Halaman tonton skenario (pola YouTube) sebagai fungsi murni: pemutar slideshow screenshot per
// langkah, rincian langkah bertab (Aksi / API / Database / Pemeriksaan / Galat v2), peta jalur tiket,
// dialog ringkasan tiket. Data: GET /api/tonton/<slug>[?run=] (lihat dataTonton di src/server.ts).
import { IKON_HASIL, LABEL_HASIL, ringkasAlasan } from './galeri.js'
import { esc, langkahKini } from './komponen.js'

export const TAB = [
  ['aksi', 'Aksi'],
  ['api', 'API'],
  ['db', 'Database'],
  ['cek', 'Pemeriksaan'],
  ['galat', 'Galat v2'],
]
/** Jumlah warna tiket di panel.css (--sr-tiket-1..6). */
export const JUMLAH_WARNA = 6

const dtk = (ms) =>
  ms == null ? '' : `${(ms / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} dtk`
const jam = (iso) =>
  iso
    ? new Date(iso).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : ''
const tglJam = (iso) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

// ── Data turunan (murni) ───────────────────────────────────────────────────

/**
 * Gabung kerangka skenario (selalu lengkap) dengan hasil langkah jalan: satu objek per langkah.
 * `data` = respons /api/tonton: `langkah` (StepInfo), `ringkas.langkah` (status/tiruan), `run.steps`.
 */

/** Semua transaksi DB satu jalan, terbaru dulu; dipasang ke tiap langkah untuk tab Database. */
export function pasangTransaksiRun(langkah) {
  const semua = langkah
    .flatMap((l) => (l.transaksi ?? []).map((t) => ({ ...t, langkah: l.n, langkahJudul: l.title })))
    .sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)))
  const akhirLangkah = [...langkah].reverse().find((l) => l.db?.perubahan?.length)
  for (const l of langkah) {
    l.semuaTransaksi = semua
    l.perubahanAkhir = akhirLangkah
      ? { n: akhirLangkah.n, title: akhirLangkah.title, perubahan: akhirLangkah.db.perubahan }
      : null
  }
  return langkah
}

export function gabungLangkah(data) {
  return pasangTransaksiRun(gabungLangkahMentah(data))
}
function gabungLangkahMentah(data) {
  const ringkas = data?.ringkas?.langkah ?? []
  const steps = data?.run?.steps ?? []
  return (data?.langkah ?? []).map((l, i) => {
    const r = ringkas[i] ?? {}
    const s = steps.find((x) => x.n === l.n) ?? {}
    return {
      ...l,
      membuktikan: l.membuktikan ?? [],
      status: r.status ?? 'belum',
      tiruan: !!r.tiruan,
      shot: s.shot ?? r.shot ?? null,
      ms: s.ms ?? null,
      error: s.error ?? null,
      aksi: s.aksi ?? [],
      requests: s.requests ?? [],
      cek: s.cek ?? [],
      db: s.db ?? null,
      transaksi: s.transaksi ?? [],
      galat: s.galat ?? [],
    }
  })
}

/** Langkah awal yang ditonton: langkah gagal pertama, kalau tidak ada langkah 1. */
export function langkahAwal(langkah) {
  return langkah.find((l) => l.status === 'gagal')?.n ?? 1
}

const STATUS_LANGSUNG = {
  lulus: 'lulus',
  gagal: 'gagal',
  berjalan: 'berjalan',
  dihentikan: 'dihentikan',
}

/**
 * Gabung jalan yang sedang berlangsung (S.run) dengan kerangka dari /api/tonton (boleh null): satu objek
 * per langkah, bentuknya sama dengan gabungLangkah supaya dipakai pemutar/rincian/peta yang sama.
 * Status = status langkah langsung (berjalan | lulus | gagal | dihentikan | belum).
 */
export function gabungLangsung(...a) {
  return pasangTransaksiRun(gabungLangsungMentah(...a))
}
function gabungLangsungMentah(run, kerangka) {
  const ringkas = kerangka?.ringkas?.langkah ?? []
  const dasar = run?.steps?.length ? run.steps : (kerangka?.langkah ?? [])
  return dasar.map((l, i) => {
    const s = run?.steps?.find((x) => x.n === l.n) ?? {}
    return {
      ...l,
      membuktikan: l.membuktikan ?? [],
      status: STATUS_LANGSUNG[s.status] ?? 'belum',
      tiruan: !!ringkas[i]?.tiruan,
      shot: s.shot ?? null,
      ms: s.ms ?? null,
      error: s.error ?? null,
      aksi: s.aksi ?? [],
      requests: s.requests ?? [],
      cek: s.cek ?? [],
      db: s.db ?? null,
      transaksi: s.transaksi ?? [],
      galat: s.galat ?? [],
    }
  })
}

/** Nomor langkah (1-based) yang sedang jalan; bila belum mulai, langkah awal yang dipakai. */
export function langkahAktifN(run) {
  if (!run) return 1
  return run.current_step != null ? run.current_step + 1 : (langkahKini(run)?.n ?? 1)
}

/** `FMS-266#3` → { key, no }; format lain → null. */
export function uraiBukti(m) {
  const x = /^([A-Z]+-\d+)#(\d+)$/.exec(String(m))
  return x ? { key: x[1], no: Number(x[2]) } : null
}

/** Peta kriteria → langkah pembukti untuk satu tiket: Map(no kriteria → [no langkah]). */
export function buktiKriteria(key, langkah) {
  const out = new Map()
  for (const l of langkah)
    for (const m of l.membuktikan ?? []) {
      const u = uraiBukti(m)
      if (u?.key !== key) continue
      out.set(u.no, [...(out.get(u.no) ?? []), l.n])
    }
  return out
}

/**
 * Peta jalur tiket: satu baris per tiket (urutan `tiket` skenario, lalu tiket yang hanya muncul di
 * `membuktikan`), satu sel per langkah. Titik di langkah yang membuktikan kriteria tiket itu (label
 * = nomor kriteria, digabung koma), garis dari titik pertama ke terakhir. `tiruan` = langkah tiruan.
 */
export function susunPeta(langkah, tiket = [], info = {}) {
  const keys = [...tiket]
  for (const l of langkah)
    for (const m of l.membuktikan ?? []) {
      const u = uraiBukti(m)
      if (u && !keys.includes(u.key)) keys.push(u.key)
    }
  return keys.map((key, i) => {
    const titik = new Map()
    for (const l of langkah)
      for (const m of l.membuktikan ?? []) {
        const u = uraiBukti(m)
        if (u?.key === key) titik.set(l.n, [...(titik.get(l.n) ?? []), u.no])
      }
    const ns = [...titik.keys()]
    const dari = ns.length ? Math.min(...ns) : null
    const sampai = ns.length ? Math.max(...ns) : null
    return {
      key,
      warna: (i % JUMLAH_WARNA) + 1,
      judul: info[key]?.judul ?? null,
      dari,
      sampai,
      sel: langkah.map((l) => {
        const no = titik.get(l.n)
        return {
          n: l.n,
          label: no ? no.sort((a, b) => a - b).join(',') : null,
          tiruan: !!(no && l.tiruan),
          // Garis menyambung ke kiri/kanan sel selama masih di dalam rentang titik pertama–terakhir.
          kiri: dari != null && l.n > dari && l.n <= sampai,
          kanan: dari != null && l.n >= dari && l.n < sampai,
        }
      }),
    }
  })
}

/** Baris peta yang titiknya jatuh di langkah n (untuk chip tiket di rincian langkah). */
export const tiketDiLangkah = (peta, n) =>
  peta
    .filter((b) => b.sel.find((s) => s.n === n)?.label)
    .map((b) => ({ key: b.key, warna: b.warna, label: b.sel.find((s) => s.n === n)?.label }))

// ── HTML ───────────────────────────────────────────────────────────────────

export function badgeHasil(st) {
  return `<span class="gl-badge ${st} tn-badge">${IKON_HASIL[st]} ${LABEL_HASIL[st]}</span>`
}

/** Kepala halaman: kembali, judul, badge hasil, alasan, pilihan jalan. */
export function kepalaTonton(data, lain = '') {
  const h = data.hasil ?? {}
  const st = h.status ?? 'belum'
  const run = data.run
  const alasan =
    st === 'gagal' || st === 'basi'
      ? `<div class="tn-alasan ${st}" role="status"><b>${st === 'gagal' ? 'Gagal' : 'Basi'}${h.run_id && run?.run_id && h.run_id !== run.run_id ? ` (jalan ${esc(h.run_id.split('/')[1] ?? h.run_id)}, bukan yang sedang ditonton)` : ''}:</b> ${esc(ringkasAlasan(h.alasan ?? run?.error ?? '', 400))}</div>`
      : ''
  const meta = [
    run ? `Jalan ${tglJam(run.ended_at ?? run.started_at)}` : 'Belum pernah dijalankan',
    h.tiruan ? `◆ ${h.tiruan} langkah tiruan` : '',
  ].filter(Boolean)
  const pilih =
    data.runs?.length > 1
      ? `<label class="tn-jalan"><span class="sr">Jalan yang ditonton</span><select id="tn-jalan" aria-label="Jalan yang ditonton">${data.runs
          .map(
            (r) =>
              `<option value="${esc(r.run_id)}"${r.run_id === run?.run_id ? ' selected' : ''}>${esc(tglJam(r.started_at))} · ${esc(r.status)}</option>`,
          )
          .join('')}</select></label>`
      : ''
  return `<header class="tn-hd"><a class="btn icon kj-kembali tn-balik" href="#/" aria-label="Kembali ke Galeri" title="Galeri"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a>
      <h1>${esc(data.judul)}</h1>${badgeHasil(st)}
      <span class="tn-meta dim">${esc(meta.join(' · '))} · <span class="mono">${esc(data.slug)}</span></span>${pilih}${run?.started_at ? `<a class="btn tb tn-lap" href="#/laporan/${esc(run.run_id)}">Laporan</a>` : ''}<button type="button" class="btn tn-putar" data-tn-putar="${esc(data.slug)}">▶ Putar</button></header>
    <div class="tn-info">${alasan}<span id="tn-lain">${lain}</span></div>`
}

/** Pemutar slideshow: screenshot langkah, banner tiruan, kontrol ⏮ ⏭. */
export function pemutar(data, langkah, n) {
  const l = langkah.find((x) => x.n === n)
  const runId = data.run?.run_id
  const gambar =
    l?.shot && runId
      ? `<img class="tn-img" alt="Screenshot langkah ${n}: ${esc(l.title)}" src="/runs/${esc(runId)}/${esc(l.shot)}">`
      : `<div class="tn-nosot">${runId ? 'Langkah ini belum punya screenshot.' : 'Belum ada jalan. Minta AI memutar skenario ini lewat chat.'}</div>`
  const tiruan = l?.tiruan
    ? '<div class="tn-tiruan" role="note">◆ TIRUAN — fitur belum ada di v2; langkah ini memakai pengganti (aksi pengecualian DB)</div>'
    : ''
  return `<div class="tn-main" role="group" aria-label="Pemutar langkah">${gambar}${tiruan}${bilahBab(langkah, n)}
    ${kontrolLangkah(langkah, n)}</div>`
}

const warnaBab = (x) =>
  x.tiruan
    ? 'tiruan'
    : x.status === 'lulus'
      ? 'lulus'
      : x.status === 'gagal' || x.status === 'dihentikan'
        ? 'gagal'
        : x.status === 'berjalan'
          ? 'jalan'
          : 'belum'

/** Bilah chapters (pola YouTube): satu potong per langkah, warna = hasil langkah, klik = pindah. */
export function bilahBab(langkah, n) {
  return `<div class="tn-bab" role="group" aria-label="Chapters">${langkah
    .map(
      (x) =>
        `<button type="button" class="tn-bab-p ${warnaBab(x)}${x.n === n ? ' kini' : ''}${x.n < n ? ' lewat' : ''}" data-ke="${x.n}" aria-label="Langkah ${x.n}: ${esc(x.title)}" title="${x.n}. ${esc(x.title)}"></button>`,
    )
    .join('')}</div>`
}

/** Kontrol ⏮ ⏭ + nomor dan judul langkah. */
export function kontrolLangkah(langkah, n) {
  const l = langkah.find((x) => x.n === n)
  const total = langkah.length
  return `<div class="tn-ctl"><button type="button" class="tn-btn" data-geser="-1" aria-label="Langkah sebelumnya"${n <= 1 ? ' disabled' : ''}>⏮</button>
      <button type="button" class="tn-btn" data-geser="1" aria-label="Langkah berikutnya"${n >= total ? ' disabled' : ''}>⏭</button>
      <span class="mono tn-no">${n} / ${total}</span><span class="tn-judul-l">· ${esc(l?.title ?? '')}</span></div>`
}

const ST_AKSI = { selesai: ['ok-t', '✓'], gagal: ['bad-t', '×'], dihentikan: ['warn-t', '■'] }

export function tabAksi(l) {
  if (!l.aksi.length) return '<p class="dim">Belum ada aksi tercatat untuk langkah ini.</p>'
  return `<ol class="tn-aksi mono">${l.aksi
    .map((a, idx) => {
      const [k, t] = ST_AKSI[a.status] ?? ['dim', '○']
      const baris = (l.transaksi ?? [])
        .filter((x) => x.aksi === idx && Array.isArray(x.db))
        .reduce((n, x) => n + x.db.reduce((m, tb) => m + tb.insert + tb.update + tb.delete, 0), 0)
      const dbTanda = baris
        ? ` <span class="dim" title="Baris DB yang berubah akibat transaksi di aksi ini">DB +${baris}</span>`
        : ''
      return `<li><span class="${k}" aria-label="${esc(a.status)}">${t}</span><span class="tn-ak-teks">${esc(a.teks)}${dbTanda}</span><span class="dim">${esc(dtk(a.ms))}</span></li>`
    })
    .join('')}</ol>${l.error ? `<pre class="tn-pre bad">${esc(l.error)}</pre>` : ''}`
}

export function tabApi(l) {
  if (!l.requests.length)
    return '<p class="dim">Tidak ada request tulis (POST/PUT/PATCH/DELETE) di langkah ini.</p>'
  return l.requests
    .map(
      (r) =>
        `<div class="tn-req mono"><span class="tn-metode">${esc(r.method)}</span><span class="tn-path">${esc(r.path)}</span><span class="${r.status >= 400 ? 'bad-t' : 'ok-t'}">${esc(r.status)}</span>${r.sumber === 'api' ? '<span class="dim" title="Lewat klien API (di belakang layar)">api</span>' : ''}</div>`,
    )
    .join('')
}

const nilai = (v) =>
  v === null || v === undefined ? '∅' : typeof v === 'object' ? JSON.stringify(v) : String(v)

const OP = { INSERT: ['ok-t', '+'], UPDATE: ['warn-t', '~'], DELETE: ['bad-t', '−'] }
export function tabelPerubahan(daftar) {
  return (daftar ?? [])
    .map((t) => {
      const ringkas = [
        t.insert && `+${t.insert}`,
        t.update && `~${t.update}`,
        t.delete && `−${t.delete}`,
      ]
        .filter(Boolean)
        .join(' ')
      const baris = (t.baris ?? [])
        .slice(0, 20)
        .map((b) => {
          const [k, tanda] = OP[b.operasi] ?? ['dim', '·']
          const kolom = (b.kolom ?? [])
            .map(
              (c) =>
                `<tr><td class="dim">${esc(c.kolom)}</td><td class="bad-t">${b.operasi === 'INSERT' ? '' : esc(nilai(c.dari))}</td><td class="ok-t">${b.operasi === 'DELETE' ? '' : esc(nilai(c.ke))}</td></tr>`,
            )
            .join('')
          return `<details class="tn-db-baris"><summary class="mono"><span class="${k}">${tanda} ${esc(b.operasi)}</span> <span class="dim">${esc(String(b.kunci ?? '').slice(0, 12))}</span></summary><table class="tn-db-tb mono"><tbody>${kolom}</tbody></table></details>`
        })
        .join('')
      const lebih =
        (t.baris?.length ?? 0) > 20
          ? `<div class="dim tn-db-nol">… ${t.baris.length - 20} baris lagi</div>`
          : ''
      return `<div class="tn-db"><div class="tn-db-hd mono"><b>${esc(t.tabel)}</b><span class="dim">${esc(ringkas)}</span></div>${baris}${lebih}</div>`
    })
    .join('')
}

/** "Per transaksi": perubahan baris tepat setelah request tulis, terisi realtime selama langkah berjalan. */
export function bagianTransaksi(l) {
  const daftar = l.transaksi ?? []
  if (!daftar.length) return ''
  const isi = daftar
    .map((t) => {
      const req = t.requests
        .map(
          (r) =>
            `<span class="mono"><b>${esc(r.method)}</b> ${esc(r.path)} <span class="dim">${esc(r.status)}</span></span>`,
        )
        .join('<br>')
      const aksi = t.aksiTeks
        ? `<div class="dim tn-db-nol">saat aksi: ${esc(t.aksiTeks)}</div>`
        : ''
      const hasil =
        t.db === undefined
          ? '<div class="dim"><span class="putar kecil" aria-hidden="true"></span> Memeriksa…</div>'
          : !t.db
            ? '<div class="dim tn-db-nol">Jejak baris tidak tersedia.</div>'
            : t.db.length
              ? tabelPerubahan(t.db)
              : '<div class="dim tn-db-nol">Tidak ada baris yang berubah.</div>'
      return `<div class="tn-tx"><div>${req}</div>${aksi}${hasil}</div>`
    })
    .join('')
  return `<div class="tn-db-judul dim">Per transaksi</div>${isi}`
}

export function tabDb(l) {
  // Perubahan TERAKHIR di seluruh jalan (bukan per langkah): transaksi terbaru dibuka, sisanya dilipat.
  const semua = l.semuaTransaksi ?? []
  const pel = (l.db?.pelanggaran ?? []).length
    ? `<div class="tn-pre bad">${l.db.pelanggaran.map((p) => esc(typeof p === 'string' ? p : (p.pesan ?? JSON.stringify(p)))).join('<br>')}</div>`
    : ''
  const kartuTx = (t, buka) => {
    const req = (t.requests ?? [])
      .map(
        (r) =>
          `<span class="mono"><b>${esc(r.method)}</b> ${esc(r.path)} <span class="dim">${esc(r.status)}</span></span>`,
      )
      .join('<br>')
    const hasil =
      t.db === undefined
        ? '<div class="dim"><span class="putar kecil" aria-hidden="true"></span> Memeriksa…</div>'
        : !t.db
          ? '<div class="dim tn-db-nol">Jejak baris tidak tersedia.</div>'
          : t.db.length
            ? tabelPerubahan(t.db)
            : '<div class="dim tn-db-nol">Tidak ada baris yang berubah.</div>'
    const ket = `<div class="dim tn-db-nol">${esc(jam(t.waktu))} · langkah ${t.langkah}${t.aksiTeks ? ` · ${esc(t.aksiTeks)}` : ''}</div>`
    return buka
      ? `<div class="tn-tx"><div>${req}</div>${ket}${hasil}</div>`
      : `<details class="tn-tx"><summary>${req}</summary>${ket}${hasil}</details>`
  }
  // Langkah dipilih/dikunci (atau tontonan jalan selesai): semua perubahan langkah itu.
  if (l.dbMode !== 'terakhir') {
    const milik = semua.filter((t) => t.langkah === l.n)
    const tx = milik.map((t, i) => kartuTx(t, i === 0)).join('')
    const total = l.db?.perubahan?.length ? tabelPerubahan(l.db.perubahan) : ''
    if (!tx && !total)
      return `${pel}<p class="dim">${l.db ? 'Tidak ada baris yang berubah di langkah ini.' : 'Perubahan DB langkah ini belum ada (tampil seketika saat ada transaksi, atau setelah langkah selesai).'}</p>`
    return `${pel}${tx ? `<div class="tn-db-judul dim">Transaksi langkah ${l.n} (${milik.length})</div>${tx}` : ''}${total ? `<div class="tn-db-judul dim">Ringkasan langkah ${l.n}</div>${total}` : ''}`
  }
  if (semua.length) {
    const [akhir, ...lalu] = semua
    return `${pel}<div class="tn-db-judul dim">Perubahan terakhir</div>${kartuTx(akhir, true)}${
      lalu.length
        ? `<details class="tn-db-lalu"><summary class="dim">Sebelumnya (${lalu.length})</summary>${lalu.map((t) => kartuTx(t, false)).join('')}</details>`
        : ''
    }`
  }
  const pa = l.perubahanAkhir
  if (pa)
    return `${pel}<div class="tn-db-judul dim">Perubahan terakhir · langkah ${pa.n}</div>${tabelPerubahan(pa.perubahan)}`
  return `${pel}<p class="dim">Belum ada perubahan DB di jalan ini. Begitu ada transaksi (request tulis), perubahannya langsung tampil di sini.</p>`
}

export function tabCek(l) {
  if (!l.cek.length) return '<p class="dim">Tidak ada pemeriksaan layar di langkah ini.</p>'
  return l.cek
    .map((c) => {
      const [k, t] =
        c.lulus === true ? ['ok-t', '✓'] : c.lulus === false ? ['bad-t', '×'] : ['dim', '–']
      return `<div class="tn-cek"><span class="${k}" aria-label="${c.lulus === true ? 'lulus' : c.lulus === false ? 'gagal' : 'tidak diperiksa otomatis'}">${t}</span> ${esc(c.judul)}${c.lulus === false ? `<div class="dim tn-cek-sub">Terlihat: ${esc(c.terlihat ?? '—')} · harapan: ${esc(c.diharapkan)}</div>` : ''}</div>`
    })
    .join('')
}

export function tabGalat(l, { salin = true } = {}) {
  if (!l.galat.length)
    return '<p class="ok-t tn-galat-ok">✓ Tidak ada galat dari v2 di langkah ini (API ≥400, console error, exception halaman).</p>'
  return `<div class="tn-galat">${l.galat
    .map(
      (
        g,
      ) => `<div class="tn-g"><div class="tn-g-hd"><span class="tn-g-src">${esc(g.sumber)}</span><span>${esc(g.judul)}</span><span class="mono dim tn-g-jam">${esc(jam(g.waktu))}</span></div>
      <pre class="tn-g-isi mono">${esc(g.isi)}</pre></div>`,
    )
    .join(
      '',
    )}${salin ? `<button type="button" class="btn tb tn-salin" data-salin-galat="${l.n}">Salin untuk chat</button>` : ''}</div>`
}

const ISI_TAB = { aksi: tabAksi, api: tabApi, db: tabDb, cek: tabCek, galat: tabGalat }

/** Panel rincian langkah: kepala (siapa, judul, chip tiket) + tab + isi tab terpilih. */
export function rincianLangkah(l, tab, chipTiket) {
  const ada = { galat: l.galat.length }
  const jml = {
    aksi: l.aksi.length,
    api: l.requests.length,
    db:
      l.dbMode === 'terakhir'
        ? (l.semuaTransaksi ?? []).length
        : (l.semuaTransaksi ?? []).filter((t) => t.langkah === l.n).length ||
          (l.db?.perubahan?.length ?? 0),
    cek: l.cek.length,
    galat: ada.galat,
  }
  const tabs = TAB.map(([k, lab]) => {
    const merah = k === 'galat' && jml.galat > 0
    return `<button type="button" role="tab" class="tn-tab${merah ? ' merah' : ''}" data-tab-tn="${k}" aria-selected="${tab === k}">${lab}${jml[k] ? ` <span class="n">${jml[k]}</span>` : ''}</button>`
  }).join('')
  const chips = chipTiket.length
    ? chipTiket
        .map(
          (t) =>
            `<span class="tn-tk w${t.warna}">${esc(t.key)} #${esc(t.label)}${l.tiruan ? ' ◆' : ''}</span>`,
        )
        .join('')
    : '<span class="tn-tk lepas">langkah pendukung</span>'
  return `<section class="tn-rincian" aria-label="Rincian langkah">
    <div class="tn-r-hd"><span class="mono dim">Langkah ${l.n}${l.who_name ? ` · ${esc(l.who_name)}` : ''}${l.ms != null ? ` · ${esc(dtk(l.ms))}` : ''}</span>
      <b>${esc(l.title)}</b>${l.deskripsi ? `<p class="dim tn-desk">${esc(l.deskripsi)}</p>` : ''}
      ${l.expect ? `<div class="tn-harus"><span class="dim">Harus terlihat</span> ${esc(l.expect)}</div>` : ''}${l.keteranganKini ? `<div class="tn-kini">${esc(l.keteranganKini)}</div>` : ''}
      <div class="tn-tks">${chips}</div>${l.berikutnya ? `<div class="dim tn-berikut">Berikutnya: ${esc(l.berikutnya)}</div>` : ''}</div>
    <div class="tn-tabs" role="tablist" aria-label="Bagian langkah">${tabs}</div>
    <div class="tn-r-isi" role="tabpanel">${(ISI_TAB[tab] ?? tabAksi)(l)}</div></section>`
}

/** Peta jalur tiket (baris per tiket, kolom per langkah). */
export function petaJalur(peta, langkah, n) {
  const kolom = langkah.length
  if (!peta.length)
    return `<section class="tn-peta" aria-label="Peta jalur tiket"><b>Peta jalur tiket</b><p class="dim">Skenario ini tidak menaut tiket dan tidak ada langkah yang membuktikan kriteria tiket (field <code>membuktikan</code>).</p></section>`
  const kepala = langkah
    .map(
      (l) =>
        `<button type="button" class="tn-kol st-${l.status}${l.n === n ? ' aktif' : ''}" data-ke="${l.n}" aria-label="Langkah ${l.n}: ${esc(l.title)}">${l.status === 'gagal' ? '● ' : ''}${l.n}</button>`,
    )
    .join('')
  const baris = peta
    .map(
      (b) =>
        `<div class="tn-jalur-label"><button type="button" class="tn-kode mono w${b.warna}" data-tiket="${esc(b.key)}" aria-haspopup="dialog">${esc(b.key)} ⓘ</button><span class="dim tn-jalur-jd">${esc(b.judul ?? (b.dari == null ? 'tidak ada langkah pembukti' : ''))}</span></div>${b.sel
          .map(
            (s) =>
              `<button type="button" class="tn-sel w${b.warna}${s.n === n ? ' aktif' : ''}" data-ke="${s.n}" aria-label="${esc(b.key)} langkah ${s.n}${s.label ? `, kriteria ${esc(s.label)}` : ''}">${s.kiri || s.kanan ? `<span class="tn-garis${s.kiri ? ' kiri' : ''}${s.kanan ? ' kanan' : ''}" aria-hidden="true"></span>` : ''}${s.label ? `<span class="tn-titik${s.tiruan ? ' tiruan' : ''}">${esc(s.label)}</span>` : ''}</button>`,
          )
          .join('')}`,
    )
    .join('')
  return `<section class="tn-peta" aria-label="Peta jalur tiket"><div class="tn-peta-hd"><b>Peta jalur tiket</b><span class="dim">titik bernomor = kriteria yang dibuktikan di langkah itu · klik kolom atau titik untuk pindah langkah</span></div>
    <div class="tn-peta-gulir"><div class="tn-peta-grid" style="grid-template-columns:150px repeat(${kolom}, minmax(34px, 1fr));min-width:${150 + kolom * 38}px"><span></span>${kepala}${baris}</div></div>
    <div class="tn-legenda dim"><span>● titik = kriteria</span><span class="warn-t">◆ tiruan</span><span>garis = rentang langkah yang menyentuh tiket</span><span>kolom terang = langkah yang sedang ditonton</span></div></section>`
}

/** Seluruh halaman tonton. */
export function halamanTonton(data, { n, tab = 'aksi', lain = '' }) {
  const langkah = gabungLangkah(data)
  if (!langkah.length)
    return `${kepalaTonton(data, lain)}<div class="empty">Skenario ini tidak punya langkah yang bisa ditonton (skema tidak valid?).</div>`
  const ke = Math.min(Math.max(1, n ?? langkahAwal(langkah)), langkah.length)
  const l = langkah.find((x) => x.n === ke)
  const peta = susunPeta(langkah, data.tiket, data.info_tiket)
  const runGalat = (data.run?.galat ?? []).length
    ? `<details class="tn-runGalat"><summary class="bad-t">Galat v2 di luar langkah (siapkan/bersihkan): ${data.run.galat.length}</summary>${tabGalat({ n: 0, galat: data.run.galat }, { salin: false })}</details>`
    : ''
  return `${kepalaTonton(data, lain)}${runGalat}
    <div class="tn-atas">${pemutar(data, langkah, ke)}${rincianLangkah(l, tab, tiketDiLangkah(peta, ke))}</div>
    ${petaJalur(peta, langkah, ke)}`
}

/** Isi dialog ringkasan tiket: judul, tahap, kriteria dengan bukti langkah atau "tidak ada bukti", tautan. */
export function isiDialogTiket(key, info, langkah) {
  const bukti = buktiKriteria(key, langkah)
  const adaKerja = !!info?.ada_kerja
  const kr = info?.kriteria ?? []
  const nomor = [...new Set([...kr.map((k) => k.no), ...bukti.keys()])].sort((a, b) => a - b)
  const baris = nomor
    .map((no) => {
      const k = kr.find((x) => x.no === no)
      const ns = bukti.get(no) ?? []
      const tombol = ns.length
        ? ns
            .map(
              (n) =>
                `<button type="button" class="tn-lompat mono" data-lompat="${n}">langkah ${n}</button>`,
            )
            .join(' ')
        : '<span class="warn-t tn-tanpa">tidak ada bukti</span>'
      return `<li><span class="tn-kr-no mono">#${no}</span><span class="tn-kr-teks">${esc(k?.kriteria ?? '(tidak tercatat di kerja.json)')}</span><span class="tn-kr-bukti">${tombol}</span></li>`
    })
    .join('')
  return `<div class="tn-dlg">
    <div class="dim">${esc(info?.judul ?? 'Tiket belum pernah diambil lewat runner')}</div>
    ${adaKerja ? `<div class="tn-dlg-meta dim">Tahap kerja: <b>${esc(info.tahap ?? '—')}</b> · Branch: <span class="mono">${esc(info.branch ?? '—')}</span></div>` : '<p class="dim">kerja.json tidak ada, jadi kriteria tiket tidak diketahui. Hanya nomor kriteria yang dirujuk <code>membuktikan</code> yang ditampilkan.</p>'}
    ${baris ? `<b>Kriteria dan bukti di skenario ini</b><ul class="tn-kr">${baris}</ul>` : '<p class="warn-t">Tidak ada kriteria atau bukti untuk tiket ini di skenario ini.</p>'}
    <div class="tn-dlg-tautan">${adaKerja ? `<a href="#/kerja/${esc(key)}">Buka halaman kerja ›</a>` : ''}${/^https?:\/\//.test(info?.url ?? '') ? `<a href="${esc(info.url)}" target="_blank" rel="noopener">Buka di Qolab ↗</a>` : ''}</div></div>`
}
