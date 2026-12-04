// Halaman Workspace (docs/EVALUASI-SPRINT-2026-12.md E3): HANYA memantau. Pita kesehatan lingkungan,
// monitor perangkat (grafik SVG 60 titik), tiga kolom slot paralel dengan terminal Claude Code, dan
// strip integrasi + antrean. Fungsi murni penghasil HTML; data dari GET /api/workspace dan /api/monitor.
import { esc } from './komponen.js'
import { barisTerminalHtml, kelasBaris } from './terminal.js'

export { kelasBaris }

const GRAFIK_W = 240
const GRAFIK_H = 64

// ── Grafik ─────────────────────────────────────────────────────────────────

/**
 * Titik-titik grafik: `nilai` (0..maks) diratakan ke kanan pada `n` kolom, sampel terbaru di tepi
 * kanan. Hasil array [x, y] siap dirangkai jadi path.
 */
export function titikGrafik(nilai, maks, n = 60) {
  const m = Math.max(maks, 1e-9)
  const mulai = n - nilai.length
  return nilai.map((v, i) => [
    ((mulai + i) / (n - 1)) * GRAFIK_W,
    GRAFIK_H - Math.max(0, Math.min(1, v / m)) * GRAFIK_H,
  ])
}

/** Path garis dari titik; kosong bila tak ada titik. */
export const pathGaris = (titik) =>
  titik.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')

/** Path area (tertutup ke dasar) dari titik. */
export function pathArea(titik) {
  if (!titik.length) return ''
  const [x0] = titik[0]
  const [x1] = titik[titik.length - 1]
  return `${pathGaris(titik)} L${x1.toFixed(1)} ${GRAFIK_H} L${x0.toFixed(1)} ${GRAFIK_H} Z`
}

/**
 * Satu grafik: `lapisan` = [{ nilai: [..], warna }] digambar dari belakang ke depan (lapisan bertumpuk
 * sudah dijumlahkan pemanggil, jadi lapisan terakhir = total).
 */
function grafik(label, lapisan, maks) {
  const garis = [16, 32, 48]
    .map((y) => `<line x1="0" y1="${y}" x2="${GRAFIK_W}" y2="${y}" class="ws-gr-kisi"/>`)
    .join('')
  const isi = lapisan
    .map((l) => {
      const t = titikGrafik(l.nilai, maks)
      return `<path d="${pathArea(t)}" fill="${l.warna}" fill-opacity="0.35" stroke="none"/><path d="${pathGaris(t)}" fill="none" stroke="${l.warna}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`
    })
    .join('')
  return `<svg class="ws-gr" viewBox="0 0 ${GRAFIK_W} ${GRAFIK_H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}">${garis}${isi}</svg>`
}

const WARNA = {
  pengguna: 'var(--sr-info-text)',
  sistem: 'var(--sr-danger-text)',
  memori: 'var(--sr-warning-text)',
  disk: 'var(--sr-danger-text)',
  slot: ['var(--sr-warning-text)', 'var(--sr-info-text)', 'var(--sr-success-text)'],
}

const f1 = (n) => n.toFixed(1).replace('.', ',')
const nadaPersen = (v, kuning, merah) => (v >= merah ? 'bad' : v >= kuning ? 'warn' : 'ok')

function kartuGrafik({ nama, nilai, nada, svg, ket }) {
  return `<div class="ws-mon"><div class="ws-mon-k"><b>${esc(nama)}</b><span class="mono ws-mon-v ${nada}">${esc(nilai)}</span></div>${svg}<div class="ws-mon-ket">${ket.map((k) => `<span>${k.warna ? `<i class="ws-titik" style="background:${k.warna}"></i>` : ''}${esc(k.teks)}</span>`).join('')}</div></div>`
}

/** Empat grafik monitor dari GET /api/monitor ({ sampel }). Belum ada sampel: kerangka kosong. */
export function monitorPerangkat(m) {
  const s = m?.sampel ?? []
  if (!s.length) return '<p class="dim">Menunggu sampel pertama monitor…</p>'
  const akhir = s[s.length - 1]
  const cpuSis = s.map((x) => x.cpu.sistem)
  const cpuTot = s.map((x) => x.cpu.pengguna + x.cpu.sistem)
  const cpuNow = akhir.cpu.pengguna + akhir.cpu.sistem
  const tekan = s.map((x) => x.memori.tekananPersen ?? 0)
  const tek = akhir.memori.tekananPersen
  // Memori per slot bertumpuk: lapisan i = jumlah slot 1..i.
  const nomor = Object.keys(akhir.slot).sort()
  const tumpuk = nomor.map((_, i) =>
    s.map((x) => nomor.slice(0, i + 1).reduce((a, n) => a + (x.slot[n] ?? 0), 0)),
  )
  const totalSlot = tumpuk.length ? (tumpuk[tumpuk.length - 1]?.[s.length - 1] ?? 0) : 0
  const maksSlot = Math.max(1024, ...(tumpuk.at(-1) ?? [0]))
  const pakaiDisk = s.map((x) => x.disk.totalGiB - x.disk.sisaGiB)
  const diskTot = akhir.disk.totalGiB
  const kartu = [
    kartuGrafik({
      nama: 'CPU',
      nilai: `${Math.round(cpuNow)}%`,
      nada: nadaPersen(cpuNow, 70, 90),
      svg: grafik(
        'Pemakaian CPU 60 sampel terakhir',
        [
          { nilai: cpuTot, warna: WARNA.pengguna },
          { nilai: cpuSis, warna: WARNA.sistem },
        ],
        100,
      ),
      ket: [
        { warna: WARNA.pengguna, teks: `Pengguna ${f1(akhir.cpu.pengguna)}%` },
        { warna: WARNA.sistem, teks: `Sistem ${f1(akhir.cpu.sistem)}%` },
        { teks: `${akhir.cpu.core} core · beban ${f1(akhir.cpu.beban)}` },
      ],
    }),
    kartuGrafik({
      nama: 'Tekanan memori',
      nilai: tek == null ? '?' : `${Math.round(tek)}%`,
      nada: tek == null ? 'ok' : nadaPersen(tek, 50, 75),
      svg: grafik(
        'Tekanan memori 60 sampel terakhir',
        [{ nilai: tekan, warna: WARNA.memori }],
        100,
      ),
      ket: [
        {
          warna: WARNA.memori,
          teks: `${f1(akhir.memori.terpakaiGiB)} / ${Math.round(akhir.memori.totalGiB)} GiB`,
        },
        {
          teks: `swap ${f1(akhir.memori.swapGiB)} GiB · terkompresi ${f1(akhir.memori.terkompresiGiB)}`,
        },
      ],
    }),
    kartuGrafik({
      nama: 'Memori per slot',
      nilai: `${f1(totalSlot / 1024)} GiB`,
      nada: 'ok',
      svg: grafik(
        'Memori proses tiap slot, bertumpuk',
        [...tumpuk].reverse().map((nilai, i) => ({
          nilai,
          warna: WARNA.slot[(tumpuk.length - 1 - i) % WARNA.slot.length],
        })),
        maksSlot,
      ),
      ket: nomor.map((n, i) => ({
        warna: WARNA.slot[i % WARNA.slot.length],
        teks: `Slot ${n} · ${f1((akhir.slot[n] ?? 0) / 1024)}`,
      })),
    }),
    kartuGrafik({
      nama: 'Disk',
      nilai: `${Math.round(akhir.disk.sisaGiB)} GiB sisa`,
      nada: akhir.disk.sisaGiB < 10 ? 'bad' : akhir.disk.sisaGiB < 20 ? 'warn' : 'ok',
      svg: grafik('Disk terpakai', [{ nilai: pakaiDisk, warna: WARNA.disk }], Math.max(diskTot, 1)),
      ket: [
        {
          warna: WARNA.disk,
          teks: `terpakai ${Math.round(diskTot - akhir.disk.sisaGiB)} dari ${Math.round(diskTot)} GiB`,
        },
      ],
    }),
  ]
  return kartu.join('')
}

// ── Pita kesehatan ─────────────────────────────────────────────────────────

/** Satu baris hijau bila sehat; merah dengan rincian dan saran bila ada yang mati / disk menipis. */
export function pitaKesehatan(w) {
  const layanan = w?.layanan ?? []
  const disk = w?.komputer?.disk
  const diskSisa = disk ? Math.round(disk.sisaGiB) : null
  const diskMasalah = diskSisa != null && diskSisa < 20
  const mati = layanan.filter((l) => !l.ok)
  if (!mati.length && !diskMasalah)
    return `<section class="ws-pita ok" aria-label="Lingkungan"><b class="ok-t">● Lingkungan sehat</b><span class="dim">${layanan.map((l) => esc(l.nama)).join(' · ')}${diskSisa != null ? ` · disk sisa ${diskSisa} GiB` : ''}</span></section>`
  const butir = layanan
    .map(
      (l) =>
        `<span>${l.ok ? '<span class="ok-t">●</span>' : '<span class="bad-t">×</span>'} ${esc(l.nama)}</span>`,
    )
    .join('')
  const disBut = diskMasalah
    ? `<span><span class="${diskSisa < 10 ? 'bad-t' : 'warn-t'}">!</span> Disk sisa ${diskSisa} GiB</span>`
    : ''
  const saran = [
    ...mati.map((l) => `${l.nama}: ${l.saran}`),
    ...(diskMasalah ? ['disk: bersihkan runs/ lama, prune Docker/Colima'] : []),
  ]
  if (!mati.length)
    return `<section class="ws-pita warn" role="status" aria-label="Lingkungan"><b class="warn-t">! Layanan hidup, disk menipis</b>${disBut}<span class="dim ws-pita-saran">Saran: ${esc(saran.join(' · '))}</span></section>`
  return `<section class="ws-pita bad" role="alert" aria-label="Lingkungan"><b class="bad-t">⚠ Lingkungan tidak siap</b>${butir}${disBut}<span class="dim ws-pita-saran">Minta di chat: ${esc(saran.join(' · '))}</span></section>`
}

// ── Kolom slot ─────────────────────────────────────────────────────────────

const STATUS_KOLOM = { bekerja: 'info', menunggu: 'warn', 'tanpa-sesi': 'idle', kosong: 'idle' }
const NAMA_TAHAP = [
  'Diambil',
  'Dipelajari',
  'Dikerjakan',
  'Diverifikasi',
  'Didokumentasikan',
  'Selesai',
]

export const rupiahToken = (n) =>
  n >= 1e6
    ? `${(n / 1e6).toFixed(1).replace('.', ',')} jt`
    : n >= 1e3
      ? `${Math.round(n / 1e3)} rb`
      : String(n)

function batangTahap(ke, status) {
  return `<div class="ws-tahap" role="img" aria-label="Tahap ${ke} dari 6: ${esc(NAMA_TAHAP[ke - 1] ?? '')}">${NAMA_TAHAP.map(
    (n, i) =>
      `<i title="${esc(n)}" class="${i + 1 < ke ? 'sudah' : i + 1 === ke ? `kini ${status}` : ''}"></i>`,
  ).join('')}</div>`
}

/** Chip kepala: pemakaian token + biaya setara API seluruh sesi hari ini (rentang transkrip). */
export function chipHariIni(h) {
  if (!h) return ''
  return `<span class="chip ws-hari" title="Token seluruh sesi tiket hari ini (masuk + cache + keluar) dan biaya setara API">Hari ini · ${esc(rupiahToken(h.token))} token · ≈ $${h.usd.toFixed(2)}</span>`
}

/** Satu kolom slot: kepala (tiket, tahap, status, pertanyaan, token) + terminal yang mengisi sisa tinggi. */
export function kolomSlot(c, aktif = true) {
  const t = c.tiket
  const nada = STATUS_KOLOM[c.status] ?? 'idle'
  const judul = c.chat ? 'Slot chat' : c.integrasi ? 'Slot integrasi' : `Slot ${c.n}`
  const tiket = t
    ? `<div class="ws-tiket"><a class="mono" href="#/kerja/${esc(t.key)}">${esc(t.key)}</a><b>${esc(t.judul)}</b></div>
       ${batangTahap(t.tahapKe, c.status)}
       <div class="ws-tahap-ket dim"><span>${t.tahapKe}/6 ${esc(NAMA_TAHAP[t.tahapKe - 1] ?? '')}</span><span>${t.kriteria.total ? `kriteria ${t.kriteria.lulus}/${t.kriteria.total}` : ''}</span></div>`
    : `<div class="ws-tiket"><b class="dim">${c.chat ? 'Slot tetap untuk kerja dari chat (bug/permintaan)' : c.integrasi ? 'Menjadi basis gabungan integrasi' : 'Tidak ada tiket'}</b></div>`
  const klaster = c.klaster?.length
    ? `<div class="dim ws-klaster">Klaster: ${c.klaster.map((k) => `<a class="mono" href="#/kerja/${esc(k)}">${esc(k)}</a>`).join(', ')}</div>`
    : ''
  const tanya = c.pertanyaan?.length
    ? `<div class="ws-tanya" role="note"><b class="warn-t">◆ Perlu dijawab di chat</b>${c.pertanyaan.map((p) => `<span>${esc(p)}</span>`).join('')}</div>`
    : ''
  const janggal = c.janggal
    ? `<div class="ws-janggal" role="alert"><b class="bad-t">! Janggal</b> ${esc(c.janggal)}</div>`
    : ''
  const term = c.terminal
  const chip = term
    ? `<span class="chip ws-biaya" title="Token sesi tiket (masuk + cache + keluar) dan biaya setara API">${esc(rupiahToken(term.token))} token · $${term.usd.toFixed(2)}</span>`
    : ''
  const baris = term?.baris?.length
    ? barisTerminalHtml(term.baris)
    : `<div class="tm-lain dim">${t ? 'Belum ada transkrip sesi untuk tiket ini.' : 'Tidak ada sesi tiket di slot ini.'}</div>`
  return `<article class="db-panel ws-kolom ${c.status}${c.janggal ? ' janggal' : ''}${aktif ? ' ws-aktif' : ''}" aria-label="${esc(judul)}">
    <div class="ws-kolom-kepala">
      <div class="ws-kolom-judul"><b>${esc(judul)}</b><span class="mono dim">:${c.portWeb}</span>${chip}</div>
      ${tiket}${klaster}
      <div class="ws-status ${nada}"><i class="ws-titik-status"></i><span>${esc(c.statusTeks)}</span></div>
      ${tanya}${janggal}
    </div>
    <div class="ws-term mono" tabindex="0" role="log" aria-label="Terminal Claude Code ${esc(judul)}">${baris}</div>
  </article>`
}

// ── Strip bawah ────────────────────────────────────────────────────────────

const CI_TEKS = { lulus: '✓ CI lulus', peringatan: '! CI peringatan', gagal: '× CI gagal' }

/** Strip integrasi: status + peringatan; daftar tiket tergabung dilipat. */
export function stripIntegrasi(g) {
  if (!g)
    return '<section class="db-panel ws-integrasi" aria-label="Integrasi"><h2 class="db-lajur-h">Integrasi</h2><p class="dim">Tidak ada gabungan integrasi aktif.</p></section>'
  const tergabung = g.tiket.filter((t) => t.status === 'tergabung')
  const lain = g.tiket.filter((t) => t.status !== 'tergabung')
  const peringatan = []
  if (g.diarsipkan?.length)
    peringatan.push(
      `Berisi tiket yang diarsipkan (${g.diarsipkan.join(', ')}) — perlu dibangun ulang`,
    )
  for (const t of lain.filter((x) => x.status === 'konflik')) peringatan.push(`Konflik di ${t.key}`)
  const status = [
    g.merge ? 'sudah di-merge' : g.push ? 'sudah di-push' : 'belum push',
    g.ci ? (CI_TEKS[g.ci] ?? g.ci) : 'CI belum',
    `${tergabung.length} tiket tergabung`,
    g.diSlot ? `di slot ${g.diSlot}` : null,
  ].filter(Boolean)
  return `<section class="db-panel ws-integrasi" aria-label="Integrasi"><h2 class="db-lajur-h">Integrasi</h2>
    <div class="ws-gb-kepala"><span class="mono">${esc(g.branch)}</span> <span class="dim">dari development ${esc(g.base)}</span></div>
    <div>${esc(status.join(' · '))}</div>
    <div class="dim">${esc(g.langkah)}</div>
    ${peringatan.map((p) => `<div class="warn-t ws-peringatan">⚠ ${esc(p)}</div>`).join('')}
    ${lain.length ? `<div class="dim">Menunggu/dikeluarkan: ${lain.map((t) => `<a class="mono" href="#/kerja/${esc(t.key)}">${esc(t.key)}</a> ${esc(t.status)}`).join(', ')}</div>` : ''}
    <details class="ws-rinci"><summary class="dim ws-rinci-ringkas">Tiket tergabung (${tergabung.length})</summary><div class="ws-gb-lipat">${tergabung.map((t) => `<a class="mono" href="#/kerja/${esc(t.key)}">${esc(t.key)}</a>`).join(' ')}</div></details></section>`
}

/**
 * Butir antrean gabungan: antrean per slot (tujuan "Slot n") lebih dulu, lalu antrean global
 * (tujuan belum ditentukan, `null`).
 * @param {any[]} antre @param {any[]} [slot] w.slot; tiap item punya `antrean` [{ key, judul, ditunda }]
 */
export function butirAntrean(antre, slot = []) {
  const perSlot = slot.flatMap((s) =>
    (s.antrean ?? []).map((a) => ({
      key: a.key,
      judul: a.judul,
      tujuan: `Slot ${s.n}`,
      ditunda: !!a.ditunda,
    })),
  )
  return [
    ...perSlot,
    ...antre.map((a) => ({ key: a.key, judul: a.judul, tujuan: null, ditunda: false })),
  ]
}

/** Antrean dengan kolom tujuan slot; antrean global (tanpa slot) = "belum ditentukan". */
export function stripAntrean(antre, dibuang = 0, slot = []) {
  const butir = butirAntrean(antre, slot)
  const isi = butir.length
    ? `<ol class="ws-antre">${butir.map((a) => `<li><a class="mono" href="#/kerja/${esc(a.key)}">${esc(a.key)}</a><span class="ws-antre-judul">${esc(a.judul)}${a.ditunda ? ' <span class="dim">(ditunda)</span>' : ''}</span><span class="ws-antre-tujuan ${a.tujuan ? 'mono' : 'dim'}" title="Tujuan">${a.tujuan ? `→ ${esc(a.tujuan)}` : 'belum ditentukan'}</span></li>`).join('')}</ol>`
    : '<p class="dim">Antrean kosong.</p>'
  return `<section class="db-panel ws-antrean" aria-label="Antrean"><h2 class="db-lajur-h">Antrean <span class="dim">${butir.length}</span></h2>${isi}${dibuang ? `<p class="dim ws-catatan">${dibuang} tiket basi disembunyikan (sudah tergabung/diarsipkan/selesai)</p>` : ''}</section>`
}

/** Label pendek tab slot (ponsel): "Slot 1", "Slot 2", "Chat". */
export const labelSlot = (c) => (c.chat ? 'Chat' : c.integrasi ? 'Integrasi' : `Slot ${c.n}`)

/**
 * Indeks kolom yang tampil di ponsel. `dipilih` (boleh null) dipakai bila masih valid; selain itu
 * kolom pertama yang berisi tiket, atau 0.
 * @param {any[]} kolom @param {number | null} [dipilih]
 */
export function slotPonsel(kolom, dipilih = null) {
  if (Number.isInteger(dipilih) && dipilih >= 0 && dipilih < kolom.length) return dipilih
  const i = kolom.findIndex((c) => c.tiket)
  return i < 0 ? 0 : i
}

/** Tab segmen pemilih slot (hanya tampil di ponsel; CSS menyembunyikannya di desktop). */
export function tabSlot(kolom, aktif) {
  return `<div class="ws-tab-slot" role="tablist" aria-label="Pilih slot">${kolom
    .map(
      (c, i) =>
        `<button type="button" role="tab" class="ws-tab" data-ws-tab="${i}" aria-selected="${i === aktif}">${esc(labelSlot(c))}${c.tiket ? '' : ' <span class="dim">kosong</span>'}</button>`,
    )
    .join('')}</div>`
}

/**
 * Halaman penuh. `monitor` = GET /api/monitor (boleh null).
 * @param {any} w
 * @param {{ galat?: string | null, monitor?: any, slotAktif?: number | null }} [opsi]
 */
export function halamanWorkspace(w, { galat = null, monitor = null, slotAktif = null } = {}) {
  const kepala = `<div class="titlerow db-kepala"><div class="titlebox"><div class="ctx">Scenario Runner · kerja paralel</div><h1>Workspace</h1></div>${chipHariIni(w?.hariIni)}<span class="dim ws-pantau">Hanya memantau · diperbarui otomatis</span></div>`
  if (galat)
    return `${kepala}<div class="errbox" role="alert"><b>Workspace gagal dimuat</b><div class="mono">${esc(galat)}</div></div>`
  if (!w) return `${kepala}<div class="empty">Memuat workspace…</div>`
  const kolom = w.kolom ?? []
  const aktif = slotPonsel(kolom, slotAktif)
  return `<div class="db ws">${kepala}<div id="ws-pita">${pitaKesehatan(w)}</div>
    <section class="ws-monitor" id="ws-monitor" aria-label="Monitor perangkat">${monitorPerangkat(monitor)}</section>
    ${tabSlot(kolom, aktif)}
    <div class="ws-kolom-baris" id="ws-kolom">${kolom.map((c, i) => kolomSlot(c, i === aktif)).join('')}</div>
    <div class="ws-bawah">${stripIntegrasi(w.integrasi)}${stripAntrean(w.antre ?? [], w.antreDibuang, w.slot ?? [])}</div></div>`
}

/** Isi dialog pilihan slot saat Ambil / Tempatkan (R-7.1a). */
export function isiPilihSlot(key, pilihan) {
  const opsi = pilihan
    .map((p) => {
      const mati = p.keadaan === 'tidak-siap'
      const judul =
        p.keadaan === 'kosong'
          ? `Slot ${p.n} · kosong`
          : p.keadaan === 'klaster'
            ? `Slot ${p.n} · gabung klaster ${p.pemakai.map((x) => x.key).join(', ')}`
            : `Slot ${p.n} · belum siap`
      return `<label class="kj-pilihan"><input type="radio" name="ws-slot" value="${p.n}"${mati ? ' disabled' : ''}><span><b>${esc(judul)}</b><span class="kj-ket">${esc(p.keterangan)}</span></span></label>`
    })
    .join('')
  // Slot terisi juga bisa diantre: kerja ini naik otomatis (branch baru, DB tidak di-reset) setelah pemakainya di-push.
  const antreSlot = pilihan
    .filter((p) => p.keadaan === 'klaster')
    .map(
      (p) =>
        `<label class="kj-pilihan"><input type="radio" name="ws-slot" value="antre:${p.n}"><span><b>⏸ Antre di slot ${p.n}</b><span class="kj-ket">Naik otomatis setelah ${esc(p.pemakai.map((x) => x.key).join(', '))} di-push; DB tidak di-reset</span></span></label>`,
    )
    .join('')
  return `<div class="kj-dialog-kepala"><h2>Ambil ${esc(key)} ke…</h2></div>
    <fieldset><legend class="db-eyebrow">Slot</legend>${opsi}${antreSlot}<label class="kj-pilihan"><input type="radio" name="ws-slot" value="antre"><span><b>⏸ Antrekan</b><span class="kj-ket">Tunggu slot kosong; tiket tetap diambil dari Qolab</span></span></label></fieldset>
    <p class="dim kj-catatan-kecil">Slot kosong: branch <span class="mono">feat/${esc(key.toLowerCase())}</span> dari development, server slot dimatikan, DB di-reset dari template lalu dimigrasi (±1 menit).</p>
    <div class="kj-dialog-aksi"><button class="btn tb" value="batal">Batal</button><button class="btn tb utama-tb" value="ok" id="ws-pilih-ok" disabled>Ambil</button></div>`
}
