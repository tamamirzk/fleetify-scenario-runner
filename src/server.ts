// Panel Scenario Runner Fleetify: http + Server-Sent Events, hanya 127.0.0.1.
// Satu jalan pada satu waktu; "Putar semua" mengantre skenario satu modul. Sasaran = server v2 lokal
// (FLEETIFY_WEB_URL), persona tenant TENANT_SLUG lewat impersonasi admin platform.
//   bun run panel              → http://localhost:4800 (jendela skenario headed)
//   HEADLESS=1 bun run panel   → tanpa jendela browser (tampilan langsung tetap jalan)

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, watch, writeFileSync } from 'node:fs'
import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import path from 'node:path'
import { aksesBacaSaja } from './core/akses.ts'
import { antreanSlot, antreanTertahan, PERINGATAN_KLASTER } from './core/antrean.ts'
import { tiketDiarsipkan } from './core/arsip.ts'
import { butuhGabungan, butuhKamu, lajurKerja } from './core/butuh-kamu.ts'
import { bagianPerhatian, jawabPertanyaan, renderCatatan } from './core/catatan.ts'
import { config, ROOT } from './core/config.ts'
import { bacaTemuan, susunDasbor, type TugasRingkas } from './core/dasbor.ts'
import { bacaGabungan, integrasiAktif, langkahGabungan } from './core/gabung.ts'
import { teksGalatUntukChat } from './core/galat-v2.ts'
import { hasilSkenario, jalanPutusan } from './core/hasil.ts'
import { jumpSources, lastResult, listRuns, readRun } from './core/history.ts'
import {
  adaKerja,
  adalahKerjaLokal,
  bacaBerkasKerja,
  bacaKerja,
  bedaBaris,
  daftarKerja,
  dataCatatan,
  FASE,
  type Fase,
  formatDua,
  KERJA_DIR,
  type Kerja,
  komentarHtml,
  perubahanQuery,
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
  gerbangGabungan,
  gerbangKerja,
  integrasikan,
  integrasiOtomatis,
  jalankanFase,
  kabarSesi,
  keadaanGabungan,
  keadaanSerah,
  keluarkanDariGabungan,
  komentarKePlane,
  lanjutGabungan,
  lepasSlotKerja,
  mulaiAntreanLatar,
  panenKerja,
  pemakaiSlot,
  periksaCatatanKerja,
  periksaMergeSemua,
  pilihanSlotKerja,
  pindahAntre,
  pindahkanSisaAntre,
  potretKerja,
  pushGabungan,
  pushKerja,
  rencanaSlotKerja,
  reviewKerja,
  selesaikanKonflikAI,
  semuaMetrik,
  sesiTerkini,
  setTahap,
  simpanLinkMr,
  simpanLinkMrGabungan,
  slotKerja,
  statusKePlane,
  tempatkanDiSlot,
  tundaKerja,
  ubahDataCatatan,
} from './core/kerja-aksi.ts'
import { buktiKriteria, type SumberSkenario } from './core/kerja-bukti.ts'
import { periksaKesehatan } from './core/kesehatan.ts'
import { kodeKerja } from './core/kode.ts'
import { bersihkanAntrean, susunKolomSlot } from './core/kolom-slot.ts'
import { bacaKomputer } from './core/komputer.ts'
import { jalanTerkunci, lepasKunci, pemegangLain } from './core/kunci.ts'
import { susunDataLaporan } from './core/laporan-data.ts'
import { closeSharedBrowser } from './core/lib.ts'
import { bacaMonitor, mulaiMonitor } from './core/monitor.ts'
import { personaName } from './core/personas.ts'
import { pratinjauTiket } from './core/pratinjau.ts'
import { modulProject, PROJECTS, statusSkenario } from './core/project.ts'
import {
  pindahStatusKunci,
  qolabDikonfigurasi,
  tugasSaya,
  tugasSayaTersimpan,
  waktuTugasSaya,
} from './core/qolab.ts'
import {
  bacaRetensi,
  daftarJalanDisk,
  hapusJalan,
  hapusTrace,
  normalRetensi,
  rencanaRetensi,
  teksByte,
} from './core/riwayat.ts'
import { Run } from './core/run.ts'
import { JENIS_TEMUAN, type JenisTemuan, type RunStatus } from './core/run-types.ts'
import {
  type BerkasSkenario,
  bacaSatu,
  bacaSemua,
  infoAlur,
  muatSkenario,
  stepInfo,
  urutAlur,
} from './core/scenarios.ts'
import {
  bukaTerminal,
  cuplikanSesi,
  FASE_SESI,
  type FaseSesi,
  hentikanSesi,
  type ModeSesi,
} from './core/sesi.ts'
import {
  defSlot,
  denganSlot,
  keadaanSlot,
  lingkunganSlot,
  matikanSlot,
  migrasiSlot,
  NOMOR_SLOT,
  type NomorSlot,
  nyalakanSlot,
  PG_SLOT,
  portSlotHidup,
  resetDbSlot,
  SLOT_CHAT,
  semuaSlot,
} from './core/slot.ts'
import {
  bacaLayar,
  bacaMutu,
  bacaTampilan,
  type LayarPanel,
  type MutuLangsung,
  TAMPILAN_BAWAAN,
  type Tampilan,
} from './core/tampilan.ts'
import { pemakaianHariIni, terminalTiket } from './core/terminal-slot.ts'
import { infoTiket, kunciTiket, ringkasJalan } from './core/tonton.ts'
import {
  bacaHarga,
  barisTerminal,
  biaya,
  lokasiTranskrip,
  type Pakai,
  rincianSprint,
  rincianTiket,
  ringkasBiayaSprint,
  semuaBerkas,
} from './core/transkrip.ts'
import { Pemeriksa } from './pemeriksaan/jalankan.ts'
import { PemeriksaUi } from './pemeriksaan/ui.ts'

const HOST = '127.0.0.1'

// `bun run panel -- --lan`: panel juga bisa dibuka dari HP di Wi-Fi yang sama. Akses dari luar
// laptop wajib token (dicetak saat start, disimpan di cookie setelah tautan dibuka sekali), dan
// aksi berdampak (push, Qolab, reset/migrasi/nyalakan slot) tetap hanya dari laptop.
// `bun run panel -- --tunnel`: untuk Cloudflare Tunnel (cloudflared → http://127.0.0.1:<port>). Sama
// seperti --lan (akses dari luar wajib kunci) tetapi hanya mendengar di 127.0.0.1, jadi tidak terbuka
// ke Wi-Fi. Pasang juga Cloudflare Access di depan tunnel sebagai pagar pertama.
const TUNNEL = process.argv.includes('--tunnel')
const LAN = TUNNEL || process.argv.includes('--lan')
// `--bebas` (atas permintaan Tams): dari luar laptop aksi tulis diizinkan juga; kunci tetap wajib.
const BEBAS = LAN && process.argv.includes('--bebas')
// `--tanpa-kunci`: akses dari luar tanpa kunci (atas permintaan Tams); aksi berdampak tetap diblok.
const TANPA_KUNCI = LAN && process.argv.includes('--tanpa-kunci')
// Kunci tetap antar-restart bila PANEL_KUNCI diisi di .env (hex), supaya cookie di HP tidak basi.
const KUNCI_LAN = LAN
  ? /^[a-f0-9]{16,}$/.test(process.env.PANEL_KUNCI ?? '')
    ? (process.env.PANEL_KUNCI as string)
    : crypto.randomUUID().replace(/-/g, '')
  : ''
// Permintaan lewat tunnel/proxy (Cloudflare dll.) masuk dari 127.0.0.1 tetapi membawa header
// penerus: diperlakukan sebagai dari luar, jadi tetap wajib kunci dan aksi berdampak tetap diblok.
const dariLaptop = (req: IncomingMessage) =>
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') &&
  !req.headers['cf-connecting-ip'] &&
  !req.headers['x-forwarded-for'] &&
  !req.headers['cf-ray']
function kunciCookie(req: IncomingMessage) {
  return /(?:^|;\s*)kunci=([a-f0-9]+)/.exec(req.headers.cookie ?? '')?.[1]
}

// `bun run panel -- --slot 3` (atau RUNNER_SLOT=3): semua jalan skenario dari panel ini diputar ke
// server slot itu (web, API, DB, Backend), sama dengan `bun run scenario <slug> --slot 3`.
{
  const i = process.argv.indexOf('--slot')
  const pilihan = i >= 0 ? process.argv[i + 1] : process.env.RUNNER_SLOT
  if (pilihan) {
    const n = Number(pilihan)
    if (!NOMOR_SLOT.includes(n as NomorSlot)) {
      console.error(`--slot harus salah satu dari ${NOMOR_SLOT.join(', ')}`)
      process.exit(2)
    }
    Object.assign(config, lingkunganSlot(defSlot(n as NomorSlot)))
  }
}

/** Jendela browser skenario tampil (headed) untuk jalan berikutnya; bawaan dari HEADLESS di .env, diganti tuas panel. */
let headed = !config.headless
const ACTIVE: RunStatus[] = ['menyiapkan', 'berjalan', 'jeda']
const MAX_LOGS = 500
const PING_MS = 20_000
const FRAME_MS = 100
const SHUTDOWN_GRACE_MS = 3000
const PANEL_DIR = path.join(ROOT, 'panel')
/** Setelan retensi riwayat (panel/CLI), di .cache/ (tidak di-commit). */
const BERKAS_RETENSI = path.join(config.cacheDir, 'riwayat-retensi.json')
const PANEL = path.join(PANEL_DIR, 'index.html')
/** Berkas statis panel: token, CSS komponen, modul JS (tanpa subfolder lain, tanpa titik ganda). */
const ASET_PANEL = /^\/((?:js\/|aset\/)?[a-z0-9-]+\.(?:css|js|svg|png))$/

let current: Run | null = null
let antrean: string[] = []
/** Jumlah skenario antrean "Putar semua" yang sedang berjalan (untuk "skenario k dari n"). */
let antreanTotal = 0
/** Sakelar panel "Jeda tiap langkah" (diingat panel di localStorage dan dikirim saat dimuat). */
let jedaTiapLangkah = false
/** Tampilan aplikasi untuk jalan berikutnya (panel mengirim pilihan tersimpannya). */
let tampilanJalan: Tampilan = TAMPILAN_BAWAAN
/** Mutu tampilan langsung (screencast saja): bawaan panel tajam; CLI/uji tetap hemat. */
let mutuLangsung: MutuLangsung = 'tajam'
/** Area tampil panel × devicePixelRatio terakhir yang dilapor peramban (batas bingkai screencast). */
let layarPanel: LayarPanel | null = null
const clients = new Set<ServerResponse>()
const liveClients = new Set<ServerResponse>()
const logs: string[] = []
let lastFrame: string | null = null
let frameTimer: ReturnType<typeof setTimeout> | null = null

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function broadcast(event: string, data: unknown) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const res of clients) res.write(msg)
}
const snapshot = () => ({
  headed,
  jeda_tiap_langkah: jedaTiapLangkah,
  tampilan: tampilanJalan,
  mutu_langsung: mutuLangsung,
  antrean,
  antrean_total: antreanTotal,
  sasaran: { web: config.webUrl, tenant: config.tenantSlug },
  run: current ? current.snapshot() : null,
})

function kirimFrame() {
  frameTimer = null
  if (!lastFrame) return
  const msg = `event: frame\ndata: ${lastFrame}\n\n`
  for (const res of liveClients) res.write(msg)
}

function attach(run: Run) {
  logs.length = 0
  lastFrame = null
  run.on('log', (l: string) => {
    logs.push(l)
    if (logs.length > MAX_LOGS) logs.shift()
    console.log(l)
    broadcast('log', l)
  })
  run.on('frame', (data: string) => {
    lastFrame = data
    if (!frameTimer) frameTimer = setTimeout(kirimFrame, FRAME_MS)
  })
  let selesai = false
  run.on('change', () => {
    broadcast('state', snapshot())
    const s = run.result.status
    if (!selesai && ['selesai', 'gagal', 'dihentikan'].includes(s)) {
      selesai = true
      if (s === 'dihentikan') antrean = []
      // Tunggu browser tertutup (trace tertulis) sebelum retensi dan skenario berikutnya di antrean.
      setTimeout(() => {
        try {
          jalankanRetensi()
        } catch (e) {
          console.log(`Retensi riwayat gagal: ${(e as Error).message}`)
        }
        lanjutAntrean(run)
      }, 6000)
    }
  })
}

/** Jalan yang tidak boleh dihapus: jalan panel ini yang belum selesai + kunci tenant proses mana pun. */
function jalanAktif(): Set<string> {
  const s = jalanTerkunci()
  if (current && !['selesai', 'gagal', 'dihentikan', 'dibatalkan'].includes(current.result.status))
    s.add(current.runId)
  return s
}

/** Retensi otomatis sesudah jalan selesai: hapus jalan lama dan trace lama sesuai setelan; dicatat di log. */
function jalankanRetensi() {
  const r = bacaRetensi(BERKAS_RETENSI)
  if (!r.aktif) return
  const aktif = jalanAktif()
  const rencana = rencanaRetensi(daftarJalanDisk(config.runsDir), r, aktif)
  let byteJalan = 0
  let byteTrace = 0
  let nJalan = 0
  let nTrace = 0
  for (const id of rencana.hapus)
    try {
      byteJalan += hapusJalan(config.runsDir, id, aktif)
      nJalan++
    } catch {
      // Dilewati (mis. sedang dipakai): dicoba lagi sesudah jalan berikutnya.
    }
  for (const id of rencana.hapusTrace)
    try {
      byteTrace += hapusTrace(config.runsDir, id, aktif)
      nTrace++
    } catch {
      // Dilewati.
    }
  if (nJalan || nTrace) {
    const l = `Retensi riwayat (simpan ${r.simpan} jalan/skenario, trace ${r.trace} terakhir${r.traceGagal ? ' + jalan gagal' : ''}): ${nJalan} jalan dihapus (${teksByte(byteJalan)}), ${nTrace} trace dihapus (${teksByte(byteTrace)})`
    console.log(l)
    logs.push(l)
    broadcast('log', l)
  }
}

function lanjutAntrean(prev: Run) {
  if (current !== prev) return
  const next = antrean.shift()
  broadcast('state', snapshot())
  if (next) mulaiJalan(next, { speed: prev.ctl.speed, autostart: 0 }).catch(() => {})
}

async function mulaiJalan(
  slug: string,
  o: { speed?: number; fromRun?: string; autostart?: number },
): Promise<Run> {
  if (current && ACTIVE.includes(current.result.status))
    throw new HttpError(409, 'Masih ada jalan yang aktif')
  if (current?.result.status === 'siap') {
    lepasKunci(config.tenantSlug)
    current.finish('dibatalkan')
  }
  const lain = pemegangLain(config.tenantSlug)
  if (lain)
    throw new HttpError(
      409,
      `Tenant "${config.tenantSlug}" sedang dipakai pemutar lain (${lain.jalan}, proses ${lain.pid}). Satu tenant = satu pemutar sekaligus: tunggu jalan itu selesai.`,
    )
  const run = new Run(muatSkenario(slug), {
    headed,
    speed: o.speed ?? 1,
    // Tontonan dari panel selalu tempo penuh, juga headless (tampilan langsung = tontonan).
    panel: true,
    jedaTiapLangkah,
    tampilan: tampilanJalan,
    mutuLangsung,
    layarPanel,
  })
  current = run
  attach(run)
  broadcast('state', snapshot())
  run
    .prepare({ fromRun: o.fromRun })
    .then(() => {
      if (o.autostart !== undefined)
        return run.start({ from: o.autostart }).catch((e: Error) => run.log(`GALAT: ${e.message}`))
    })
    .catch(() => {})
  return run
}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  type = 'application/json; charset=utf-8',
) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
  res.end(Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = ''
  for await (const chunk of req) raw += chunk
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
}

const TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.zip': 'application/zip',
  '.md': 'text/markdown; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
}

function requireRun(): Run {
  if (!current) throw new HttpError(409, 'Belum ada jalan')
  return current
}

/** Ringkasan satu berkas untuk kartu dan pratinjau. */
function kartu(b: BerkasSkenario, semua: BerkasSkenario[] = bacaSemua()) {
  const s = b.skenario
  const last = lastResult(b.slug)
  return {
    slug: b.slug,
    task: b.task,
    path: b.path,
    mtime: b.mtime,
    valid: !!s,
    masalah: b.masalah,
    title: s?.judul ?? null,
    tujuan: s?.tujuan ?? null,
    estimasi: s?.estimasi ?? null,
    modul: s?.modul ?? null,
    // Kedudukan di grup: alur lurus atau belok (dari langkah n alur lurus); null = lepas.
    alur: infoAlur(b, semua),
    langkah: s?.langkah.length ?? null,
    persona: s?.persona.length ?? null,
    // Tiket Qolab (FMS-123): tautan dari daftar Tugas saya terakhir bila ada (URL Qolab butuh id tugas).
    tiket: (s?.tiket ?? []).map((key) => ({
      sumber: 'plane' as const,
      key,
      url: tugasSayaTersimpan()?.tugas.find((t) => t.key === key)?.url,
    })),
    pemilik: s?.pemilik ?? null,
    status_tertulis: s?.status ?? null,
    status: statusSkenario(s?.status, last),
    last,
    // Putusan hasil run terakhir (lulus/gagal/basi/belum), terpisah dari status penulisan.
    hasil: hasilSkenario(b.slug, s),
  }
}

/** Halaman tonton: kerangka skenario + hasil jalan (default: jalan terakhir yang bermakna) + info tiket. */
function dataTonton(slug: string, runId: string | null) {
  const b = bacaSatu(slug)
  const s = b.skenario
  const k = kartu(b)
  const daftar = listRuns(slug)
  let run = null
  try {
    if (runId) run = readRun(runId.startsWith(`${slug}/`) ? runId : `${slug}/${runId}`)
    else {
      // Tontonan bawaan: jalan terakhir yang punya screenshot langkah. Jalan yang gagal sebelum
      // langkah pertama (mis. lingkungan mati) tetap terlihat lewat badge hasil dan pilihan jalan.
      const putusan = jalanPutusan(slug)
      run = putusan?.steps.some((x) => x.shot) ? putusan : null
      for (const r of daftar) {
        if (run) break
        const c = readRun(r.run_id)
        if (c.steps.some((x) => x.shot)) run = c
      }
      run ??= putusan ?? (daftar[0] ? readRun(daftar[0].run_id) : null)
    }
  } catch {
    run = null
  }
  return {
    slug,
    judul: s?.judul ?? slug,
    tujuan: s?.tujuan ?? null,
    task: b.task,
    alur: k.alur,
    hasil: k.hasil,
    tiket: s?.tiket ?? [],
    ringkas: ringkasJalan(s, run),
    langkah: (s?.langkah ?? []).map((l, i) => stepInfo(l, i)),
    run,
    runs: daftar
      .slice(0, 15)
      .map((r) => ({ run_id: r.run_id, status: r.status, started_at: r.started_at })),
    info_tiket: Object.fromEntries(kunciTiket(s).map((x) => [x, infoTiket(x)])),
  }
}

function detail(b: BerkasSkenario) {
  const s = b.skenario
  const k = kartu(b)
  return {
    ...k,
    raw: b.raw,
    detail: s && {
      ...s,
      tiket: k.tiket,
      persona: s.persona.map((p) => ({ ...p, nama: personaName(p.siapa) })),
      steps: s.langkah.map((l, i) => ({
        ...stepInfo(l, i),
        reach: i === 0 || !!l.capai,
        aksi: l.aksi.length,
        jump_runs: i > 0 ? jumpSources(b.slug, i) : [],
      })),
    },
    runs: listRuns(b.slug).slice(0, 20),
  }
}

/** Temuan "Skenario salah" yang masih berlaku: dari jalan atas versi berkas yang sekarang.
 * Begitu AI mengubah berkas, temuan lama dianggap sudah ditangani. */
function catatanAi(task?: string) {
  const out = []
  for (const b of bacaSemua()) {
    if (task && b.task !== task) continue
    for (const r of listRuns(b.slug)) {
      if (r.file_mtime !== b.mtime) continue
      const full = readRun(r.run_id)
      for (const f of full.findings)
        if (f.jenis === 'skenario')
          out.push({
            path: b.path,
            slug: b.slug,
            run_id: r.run_id,
            at: f.at,
            step_n: f.step_n,
            step: f.step,
            aksi: f.aksi,
            note: f.note,
            error: f.step_n ? (full.steps[f.step_n - 1]?.error ?? null) : null,
            screenshot: f.screenshot ? `runs/${r.run_id}/${f.screenshot}` : null,
          })
    }
  }
  out.sort((a, b) => (a.at < b.at ? 1 : -1))
  const teks = out.length
    ? [
        'Perbaiki skenario JSON berikut berdasarkan temuan "Skenario salah" dari panel Scenario Runner.',
        'Ikuti docs/SKEMA-SKENARIO.md, lalu jalankan bun run check:scenarios dan putar ulang skenarionya.',
        '',
        ...out.map((c, i) =>
          [
            `${i + 1}. ${c.path}${c.step_n ? ` · langkah ${c.step_n} "${c.step}"` : ''}`,
            c.aksi ? `   Aksi saat itu: ${c.aksi}` : null,
            `   Temuan: ${c.note}`,
            c.error ? `   Galat langkah: ${c.error}` : null,
            c.screenshot ? `   Screenshot: ${c.screenshot}` : null,
          ]
            .filter(Boolean)
            .join('\n'),
        ),
      ].join('\n')
    : ''
  return { items: out, teks }
}

function hapusBanyak(body: Record<string, unknown>, jenis: 'jalan' | 'trace') {
  if (body.konfirmasi !== true) throw new HttpError(400, 'Penghapusan butuh konfirmasi')
  const ids = Array.isArray(body.run_ids) ? body.run_ids.map(String) : []
  if (!ids.length) throw new HttpError(400, 'Tidak ada jalan yang dipilih')
  const aktif = jalanAktif()
  const dihapus: string[] = []
  const gagal: { run_id: string; alasan: string }[] = []
  let byte = 0
  for (const id of ids)
    try {
      byte +=
        jenis === 'jalan'
          ? hapusJalan(config.runsDir, id, aktif)
          : hapusTrace(config.runsDir, id, aktif)
      dihapus.push(id)
    } catch (e) {
      gagal.push({ run_id: id, alasan: (e as Error).message })
    }
  const l = `Riwayat: ${jenis === 'jalan' ? `${dihapus.length} jalan dihapus` : `${dihapus.length} trace dihapus`} (${teksByte(byte)})${gagal.length ? `, ${gagal.length} ditolak` : ''}`
  console.log(l)
  broadcast('log', l)
  broadcast('riwayat', Date.now())
  return { dihapus, gagal, byte }
}

/** Detail kerja untuk panel: keadaan, tiket, rencana, beda DB sebelum/sesudah per query. */
/**
 * Status Qolab terkini per kunci, dari daftar Tugas saya (cache 60 detik). Salinan di
 * kerja.json hanya status saat tiket diambil; status di Qolab bisa berubah sesudahnya.
 * Qolab tak terjangkau → peta kosong, dan status salinan yang dipakai.
 */
/** Status Qolab per tiket; `segar` = datang dari Qolab (atau cache < 60 dtk), bukan salinan lama. */
async function statusPlaneTerkini(): Promise<{ status: Map<string, string>; segar: boolean }> {
  if (!qolabDikonfigurasi()) return { status: new Map(), segar: false }
  const peta = (h: ReturnType<typeof tugasSayaTersimpan>) =>
    new Map((h?.tugas ?? []).map((t) => [t.key, t.status]))
  try {
    // Qolab lambat tidak boleh menahan laporan: lewat 2 detik, pakai daftar terakhir yang
    // tersimpan (jam ceknya ikut tampil, ditandai belum segar), sementara pengambilan ulang jalan terus.
    const batas = new Promise<null>((r) => setTimeout(() => r(null), 2000))
    const hasil = await Promise.race([tugasSaya(), batas])
    return hasil
      ? { status: peta(hasil), segar: true }
      : { status: peta(tugasSayaTersimpan()), segar: false }
  } catch {
    return { status: peta(tugasSayaTersimpan()), segar: false }
  }
}
const denganStatusTerkini = (k: Kerja, status: Map<string, string>): Kerja => {
  const kini = status.get(k.key)
  return kini && kini !== k.plane.status ? { ...k, plane: { ...k.plane, status: kini } } : k
}

async function detailKerja(key: string) {
  // Kerja lokal (tanpa tiket Qolab) tidak pernah memanggil Qolab.
  const lokal = adalahKerjaLokal(bacaKerja(key))
  const { status, segar } = lokal
    ? { status: new Map<string, string>(), segar: false }
    : await statusPlaneTerkini()
  const k = denganStatusTerkini(bacaKerja(key), status)
  const baca = (fase: Fase, file: string | null) => {
    if (!file) return null
    const f = path.join(KERJA_DIR, key, fase, file)
    return existsSync(f)
      ? (JSON.parse(readFileSync(f, 'utf8')).baris as Record<string, unknown>[])
      : null
  }
  const db = k.target.db.map((t) => {
    const a = baca('sebelum', k.potret.sebelum?.db.find((d) => d.nama === t.nama)?.file ?? null)
    const b = baca('sesudah', k.potret.sesudah?.db.find((d) => d.nama === t.nama)?.file ?? null)
    const beda = a && b ? bedaBaris(a, b) : null
    const galat = (fase: Fase) => k.potret[fase]?.db.find((d) => d.nama === t.nama)?.galat ?? null
    return {
      nama: t.nama,
      galatSebelum: galat('sebelum'),
      galatSesudah: galat('sesudah'),
      keterangan: t.keterangan ?? null,
      sql: t.sql,
      sebelum: a,
      sesudah: b,
      beda: beda && {
        ditambah: beda.ditambah.length,
        dihapus: beda.dihapus.length,
        berubah: beda.berubah.length,
        kolom: [...new Set(beda.berubah.flatMap((x) => x.kolom))],
      },
      // Bentuk "Perubahan data" laporan skenario, untuk panel kanan tab Data.
      perubahan: a && b ? perubahanQuery(t.nama, a, b) : [],
    }
  })
  return {
    kerja: k,
    tiket: bacaBerkasKerja(key, 'tiket.md'),
    // Catatan = dokumen hidup: bagian tulisan + bagian data yang dirender (R-8.1).
    // Kerja format 2 tidak punya catatan.md: laporannya lima kartu dari kerja.json.
    catatan: formatDua(k)
      ? null
      : renderCatatan({
          key,
          md: bacaBerkasKerja(key, 'catatan.md'),
          data: dataCatatan(k),
          verifikasi: k.verifikasi,
        }),
    periksa: {
      brief: periksaCatatanKerja(key, 'brief'),
      akhir: periksaCatatanKerja(key, 'akhir'),
    },
    perhatian: bagianPerhatian(bacaBerkasKerja(key, 'catatan.md')),
    butuh: butuhKamu(k, {
      brief: periksaCatatanKerja(key, 'brief'),
      akhir: periksaCatatanKerja(key, 'akhir'),
    }),
    // Kapan status Qolab terakhir dicek; segar = status di atas datang dari Qolab, bukan salinan.
    plane: lokal
      ? { lokal: true, dicek: null, segar: false }
      : { dicek: waktuTugasSaya(), segar: segar && status.has(key) },
    db,
    komentar: komentarHtml(k),
    bukti: buktiKerja(k),
  }
}

/** Tabel kriteria → bukti: skenario yang menautkan tiket ini + status langkah dari jalan terakhirnya. */
function buktiKerja(k: Kerja) {
  const sumber: SumberSkenario[] = []
  for (const b of bacaSemua()) {
    if (!b.skenario?.tiket.includes(k.key)) continue
    const j = jalanPutusan(b.slug)
    sumber.push({
      slug: b.slug,
      skenario: b.skenario,
      langkah: j ? b.skenario.langkah.map((_, i) => j.steps[i]?.status) : null,
    })
  }
  return buktiKriteria(k, sumber)
}

/** Cache hasil berat per tiket, dikunci ukuran+mtime berkas transkrip (tidak diurai ulang bila sama). */
const cacheTranskrip = new Map<string, { sidik: string; nilai: unknown }>()
function dariTranskrip<T>(
  key: string,
  jenis: string,
  id: string | undefined,
  hitung: () => T,
): T | null {
  const l = lokasiTranskrip(id)
  if (!l) return null
  const sidik = semuaBerkas(l)
    .map((f) => {
      const st = statSync(f)
      return `${st.size}:${st.mtimeMs}`
    })
    .join('|')
  const kunci = `${jenis}:${key}`
  const c = cacheTranskrip.get(kunci)
  if (c && c.sidik === sidik) return c.nilai as T
  const nilai = hitung()
  cacheTranskrip.set(kunci, { sidik, nilai })
  return nilai
}

/** Biaya token sesi Claude tiket (total + per tahap); ada=false bila belum ada sesi/transkrip. */
function biayaKerja(k: Kerja) {
  const hasil = dariTranskrip(k.key, 'biaya', k.sesi?.id, () => {
    const r = rincianTiket(k, (t) => t)
    if (!r) return null
    const harga = bacaHarga()
    const token = (p: Pakai) =>
      Object.values(p).reduce((a, v) => a + v.in + v.cacheTulis + v.cacheBaca + v.out, 0)
    const ringkas = (p: Pakai) => ({ token: token(p), usd: biaya(p, harga).usd })
    // Model dominan = yang paling banyak token (nama apa adanya dari transkrip; panel merapikan).
    const model = Object.entries(r.total).sort(
      (a, b) =>
        b[1].in +
        b[1].cacheTulis +
        b[1].cacheBaca +
        b[1].out -
        (a[1].in + a[1].cacheTulis + a[1].cacheBaca + a[1].out),
    )[0]?.[0]
    return {
      model: model ?? null,
      potong: r.potong,
      catatan: r.catatan ?? null,
      total: ringkas(r.total),
      bagian: r.bagian.map((b) => ({ label: b.label, ...ringkas(b.pakai) })),
      tidakDikenal: biaya(r.total, harga).tidakDikenal,
    }
  })
  return hasil ? { ada: true, ...hasil } : { ada: false }
}

/** Baris terminal sesi Claude tiket (baca-saja), dari transkrip utama `.jsonl`. */
function terminalKerja(k: Kerja) {
  const baris = dariTranskrip(k.key, 'terminal', k.sesi?.id, () => {
    const l = lokasiTranskrip(k.sesi?.id)
    return l ? barisTerminal(l.utama, { batas: 400 }) : []
  })
  return {
    ada: baris !== null,
    hidup: k.sesi?.status === 'bekerja',
    status: k.sesi?.status ?? null,
    baris: baris ?? [],
  }
}

const REDIS_CONF = '/opt/homebrew/etc/redis.conf'

/** Kerja yang gerbang CI-nya sedang berjalan di latar (proses panel ini). */
const gerbangBerjalan = new Set<string>()

/** Gerbang CI gabungan (K20) sedang berjalan di latar. */
let gerbangGabunganBerjalan = false

/** Aksi gabungan (K20): keadaan, buat, lanjut, keluarkan, batal, gerbang, push, link MR, konflik AI. */
async function ruteGabung(req: IncomingMessage, aksi: string | null) {
  if (req.method === 'GET' && !aksi) return keadaanGabungan(gerbangGabunganBerjalan)
  if (req.method !== 'POST') throw new HttpError(405, 'Metode tidak didukung')
  const body = await readBody(req)
  const tolak = (e: unknown, kode = 409): never => {
    throw e instanceof HttpError ? e : new HttpError(kode, (e as Error).message)
  }
  try {
    if (aksi === 'gerbang') {
      if (!bacaGabungan()) throw new HttpError(409, 'Tidak ada gabungan aktif')
      if (gerbangGabunganBerjalan) throw new HttpError(409, 'Gerbang CI gabungan sedang berjalan')
      gerbangGabunganBerjalan = true
      gerbangGabungan()
        .catch((e) => console.error('gerbang gabungan:', (e as Error).message))
        .finally(() => {
          gerbangGabunganBerjalan = false
        })
      return keadaanGabungan(true)
    }
    if (gerbangGabunganBerjalan) throw new HttpError(409, 'Gerbang CI gabungan sedang berjalan')
    if (aksi === 'buat') {
      const keys = Array.isArray(body.keys) ? body.keys.map(String) : []
      buatGabungan(String(body.branch ?? '').trim(), keys)
    } else if (aksi === 'lanjut') lanjutGabungan()
    else if (aksi === 'keluarkan') keluarkanDariGabungan(String(body.key ?? ''))
    else if (aksi === 'batal') {
      if (body.konfirmasi !== true) throw new HttpError(400, 'Batalkan gabungan butuh konfirmasi')
      batalkanGabungan()
    } else if (aksi === 'push') {
      // Push hanya dari klik Tams (R-2.3); syarat diperiksa ulang di pushGabungan.
      if (body.konfirmasi !== true) throw new HttpError(400, 'Push butuh konfirmasi')
      pushGabungan()
    } else if (aksi === 'mr') simpanLinkMrGabungan(String(body.url ?? ''))
    else if (aksi === 'konflik') await selesaikanKonflikAI(String(body.key ?? ''), config.port)
    else throw new HttpError(404, `Aksi gabungan tidak dikenal: ${aksi}`)
  } catch (e) {
    tolak(e)
  }
  return keadaanGabungan(gerbangGabunganBerjalan)
}

/** Satu potret per waktu dalam proses panel (di samping kunci tenant). */
let potretBerjalan: string | null = null

/** Layanan bersama di luar slot: Postgres/Redis native, Authentik dan Colima (Docker). */
async function layananBersama() {
  const sh = (c: string) => spawnSync('bash', ['-c', c], { encoding: 'utf8' })
  const pg = sh(`${PG_SLOT.bin}/psql -p ${PG_SLOT.port} -d postgres -Atc 'select 1'`).status === 0
  const pw =
    /^requirepass\s+(\S+)/m.exec(
      existsSync(REDIS_CONF) ? readFileSync(REDIS_CONF, 'utf8') : '',
    )?.[1] ?? ''
  const redis =
    sh(`redis-cli -p 6380 ping`).stdout?.trim() === 'PONG' ||
    spawnSync('redis-cli', ['-p', '6380', 'ping'], {
      encoding: 'utf8',
      env: { ...process.env, REDISCLI_AUTH: pw },
    }).stdout?.trim() === 'PONG'
  const ak = await fetch('http://localhost:9000/-/health/live/', {
    signal: AbortSignal.timeout(2500),
  })
    .then((r) => r.status < 500)
    .catch(() => false)
  const colima =
    sh('colima status 2>&1').stdout?.includes('is running') ||
    sh('colima status 2>&1').stderr?.includes('is running')
  return [
    {
      id: 'postgres',
      nama: `Postgres native :${PG_SLOT.port}`,
      ok: pg,
      saran: 'brew services start postgresql@16',
    },
    { id: 'redis', nama: 'Redis native :6380', ok: redis, saran: 'brew services start redis' },
    { id: 'authentik', nama: 'Authentik (login) :9000', ok: ak, saran: 'colima start' },
    { id: 'colima', nama: 'Colima (Docker)', ok: !!colima, saran: 'colima start' },
  ]
}

/** Halaman Workspace (R-7.6, R-7.9): slot, layanan bersama, Antre, dan komputer. */
async function susunWorkspace() {
  const pemakai = pemakaiSlot()
  const semua = daftarKerja()
  const slot = semuaSlot().map((d) => {
    const k = keadaanSlot(d)
    const p = pemakai.get(d.n) ?? []
    const sesi = p.map((x) => semua.find((y) => y.key === x.key)?.sesi).find((x) => x)
    return {
      ...k,
      pemakai: p,
      antrean: antreanSlot(semua, d.n).map((x) => ({
        key: x.key,
        judul: x.judul,
        urutan: x.antre?.urutan ?? null,
        ditunda: !!x.ditunda,
        peringatan: x.peringatanAntre?.alasan ?? null,
      })),
      chat: d.n === SLOT_CHAT,
      sesi: sesi ?? null,
      diam: (k.api || k.web) && sesi?.status !== 'bekerja',
    }
  })
  const komputer = bacaKomputer(
    slot.map((x) => [`Slot ${x.n}`, x.worktree]),
    slot.filter((x) => x.diam).map((x) => `slot ${x.n}`),
  )
  const gabungan = bacaGabungan()
  const tergabung = (gabungan?.tiket ?? [])
    .filter((t) => t.status === 'tergabung')
    .map((t) => t.key)
  const { antre, dibuang: antreDibuang } = bersihkanAntrean(semua, tergabung)
  const kolom = susunKolomSlot({
    slot: slot.map((x) => ({
      n: x.n,
      chat: x.chat,
      branch: x.branch,
      portWeb: x.portWeb,
      api: x.api,
      web: x.web,
    })),
    kerja: semua,
    integrasiSlot: integrasiAktif()?.diSlot ?? null,
  }).map((c) => {
    const k = c.tiket ? semua.find((y) => y.key === c.tiket?.key) : undefined
    return { ...c, terminal: k ? terminalTiket(k) : null }
  })
  const integrasi = gabungan
    ? {
        branch: gabungan.branch,
        base: gabungan.base.slice(0, 8),
        diSlot: gabungan.diSlot ?? null,
        merge: !!gabungan.merge,
        push: !!gabungan.push,
        ci: gabungan.gerbangCi?.hasil ?? null,
        langkah: langkahGabungan(gabungan).alasan,
        tiket: gabungan.tiket.map((t) => ({ key: t.key, status: t.status })),
        // Tiket yang diarsipkan/dibatalkan tapi masih ada di gabungan: perlu dibangun ulang.
        diarsipkan: tiketDiarsipkan(
          gabungan.tiket,
          (key) => {
            const p = semua.find((y) => y.key === key)?.plane
            return p?.status_baru ?? p?.status ?? ''
          },
          config.integrasiArsipBranch,
        ),
      }
    : null
  return {
    slot,
    kolom,
    integrasi,
    antreDibuang,
    hariIni: pemakaianHariIni(semua),
    layanan: await layananBersama(),
    antre,
    rencana: { usulan: rencanaSlotKerja(), peringatan: PERINGATAN_KLASTER },
    komputer,
    pilihan: pilihanSlotKerja(),
  }
}

/** Aksi per slot: nyalakan, matikan, migrasi, reset-db. */
async function ruteSlot(req: IncomingMessage, n: number, aksi: string) {
  if (req.method !== 'POST') throw new HttpError(405, 'Metode tidak didukung')
  if (!(NOMOR_SLOT as readonly number[]).includes(n))
    throw new HttpError(404, `Slot ${n} tidak ada`)
  const d = defSlot(n as NomorSlot)
  try {
    if (aksi === 'nyalakan') {
      // Batas dinamis (R-7.2): tolak slot baru saat memori tertekan, beri saran slot yang diam.
      const w = await susunWorkspace()
      if (!w.komputer.bolehNyalakanSlot)
        throw new HttpError(
          409,
          `Memori tertekan (${w.komputer.memori.bebasPersen}% bebas): ${w.komputer.peringatan[0]?.saran ?? 'matikan server slot yang diam'}`,
        )
      nyalakanSlot(d)
    } else if (aksi === 'matikan') matikanSlot(d)
    else if (aksi === 'migrasi')
      return { langkah: migrasiSlot(d), workspace: await susunWorkspace() }
    else if (aksi === 'reset') resetDbSlot(d)
    else if (aksi === 'mulai') {
      // Mulai antrean slot (K21): proses terpisah, tidak menahan respons.
      if (pemakaiSlot().get(n)?.length) throw new HttpError(409, `Slot ${n} masih dipakai`)
      mulaiAntreanLatar(n)
    } else if (aksi === 'sisa') {
      // Antrean tertahan: pindahkan seluruh sisa antrean slot ini ke slot lain (atau global).
      const body = await readBody(req)
      const ke = body.ke === 'global' ? 'global' : Number(body.ke)
      if (ke !== 'global' && (!(NOMOR_SLOT as readonly number[]).includes(ke) || ke === n))
        throw new HttpError(400, 'Pilih slot tujuan yang berbeda')
      return { dipindah: pindahkanSisaAntre(n, ke), workspace: await susunWorkspace() }
    } else throw new HttpError(404, `Aksi slot tidak dikenal: ${aksi}`)
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(409, (e as Error).message)
  }
  return { workspace: await susunWorkspace() }
}

async function rutekerja(req: IncomingMessage, key: string, aksi: string | null) {
  const body = req.method === 'POST' ? await readBody(req) : {}
  if (req.method === 'GET' && !aksi) {
    if (!adaKerja(key)) throw new HttpError(404, `${key} belum diambil`)
    return detailKerja(key)
  }
  if (req.method === 'GET' && aksi === 'biaya') {
    if (!adaKerja(key)) throw new HttpError(404, `${key} belum diambil`)
    return biayaKerja(bacaKerja(key))
  }
  if (req.method === 'GET' && aksi === 'terminal') {
    if (!adaKerja(key)) throw new HttpError(404, `${key} belum diambil`)
    return terminalKerja(bacaKerja(key))
  }
  if (req.method === 'GET' && aksi === 'serah') return keadaanSerah(key, gerbangBerjalan.has(key))
  if (req.method === 'GET' && aksi === 'kesehatan') {
    const k = bacaKerja(key)
    return denganSlot(slotKerja(k), () =>
      periksaKesehatan({ commitKerja: k.commit.at(-1) ?? null }),
    )
  }
  if (req.method === 'GET' && aksi === 'sesi') {
    const t = await sesiTerkini(key)
    return { ...t, cuplikan: t.tmux.ada ? await cuplikanSesi(key) : [] }
  }
  if (req.method === 'GET' && aksi === 'kode') {
    if (!adaKerja(key)) throw new HttpError(404, `${key} belum diambil`)
    return kodeKerja(bacaKerja(key), config.v2RepoDir)
  }
  if (req.method !== 'POST') throw new HttpError(405, 'Metode tidak didukung')
  if (aksi === 'ambil') {
    if (adaKerja(key) && adalahKerjaLokal(bacaKerja(key)))
      throw new HttpError(400, `${key} kerja lokal (tanpa tiket Qolab): tidak ada yang diambil`)
    if (!qolabDikonfigurasi()) throw new HttpError(400, 'Qolab belum dikonfigurasi')
    try {
      await ambilKerja(key)
    } catch (e) {
      throw new HttpError(502, (e as Error).message)
    }
    return detailKerja(key)
  }
  if (aksi === 'tahap') {
    const t = String(body.tahap ?? '') as Tahap
    if (!TAHAP.includes(t)) throw new HttpError(400, `Tahap tidak dikenal: ${t}`)
    try {
      setTahap(key, t, String(body.catatan ?? ''))
    } catch (e) {
      // Gerbang catatan menolak maju (R-8.1): kembalikan alasannya apa adanya.
      throw new HttpError(409, (e as Error).message)
    }
    return detailKerja(key)
  }
  if (aksi === 'gerbang') {
    // Gerbang CI penuh berjalan di latar (R-4.1); hasilnya tersimpan di kerja.json.
    if (gerbangBerjalan.has(key)) throw new HttpError(409, 'Gerbang CI sedang berjalan')
    gerbangBerjalan.add(key)
    gerbangKerja(key, 'ci')
      .catch((e) => console.error(`gerbang ${key}:`, (e as Error).message))
      .finally(() => gerbangBerjalan.delete(key))
    return keadaanSerah(key, true)
  }
  if (aksi === 'push') {
    // Push hanya dari klik Tams di panel (R-2.3); syarat diperiksa ulang di sini (R-4.2).
    if (body.konfirmasi !== true) throw new HttpError(400, 'Push butuh konfirmasi')
    if (gerbangBerjalan.has(key)) throw new HttpError(409, 'Gerbang CI sedang berjalan')
    try {
      pushKerja(key)
    } catch (e) {
      throw new HttpError(409, (e as Error).message)
    }
    return keadaanSerah(key)
  }
  if (aksi === 'mr') {
    try {
      simpanLinkMr(key, String(body.url ?? ''))
    } catch (e) {
      throw new HttpError(400, (e as Error).message)
    }
    return keadaanSerah(key)
  }
  if (aksi === 'slot') {
    // Tempatkan di slot (kosong → branch baru + reset DB; terisi → gabung klaster) (R-7.1a).
    try {
      const { langkah } = tempatkanDiSlot(key, Number(body.n) as NomorSlot)
      return { ...(await detailKerja(key)), langkah }
    } catch (e) {
      throw new HttpError(409, (e as Error).message)
    }
  }
  if (aksi === 'antre') {
    // Antre global, atau di slot tertentu (body.slot): naik otomatis setelah slot itu dilepas.
    try {
      antrekanKerja(key, body.slot ? { slot: Number(body.slot) } : {})
    } catch (e) {
      throw new HttpError(409, (e as Error).message)
    }
    return detailKerja(key)
  }
  if (aksi === 'urut') {
    try {
      aturUrutAntre(key, body.arah === 'turun' ? 'turun' : 'naik')
    } catch (e) {
      throw new HttpError(409, (e as Error).message)
    }
    return detailKerja(key)
  }
  if (aksi === 'pindah') {
    // Pindah antrean ke slot lain, atau `global` (= keluarkan dari antrean slot).
    try {
      pindahAntre(key, body.ke === 'global' ? 'global' : Number(body.ke))
    } catch (e) {
      throw new HttpError(409, (e as Error).message)
    }
    return detailKerja(key)
  }
  if (aksi === 'lepas') {
    lepasSlotKerja(key)
    return detailKerja(key)
  }
  if (aksi === 'review') {
    // ◆B (R-9.2): Setuju → Didokumentasikan lalu fase Serahkan; Minta ubah → fase Lanjutkan.
    const setuju = body.setuju === true
    const teks = String(body.teks ?? '')
    try {
      const r = reviewKerja(key, setuju, teks)
      // Mode integrasi: tiket yang disetujui langsung digabung ke slot integrasi (tanpa Serahkan
      // per tiket; gerbang CI dan push per tonggak), slotnya dilepas, antrean berjalan.
      if (setuju && integrasiAktif()) {
        integrasikan(key)
        return detailKerja(key)
      }
      if (body.jalankan !== false)
        await jalankanFase(key, setuju ? 'serahkan' : 'lanjut', 'terminal', {
          port: config.port,
          teks: setuju
            ? undefined
            : `Minta ubah #${r.mintaUbah} dari review Tams: ${teks}. Setelah dikerjakan: bun run kerja ubah-selesai ${key} ${r.mintaUbah}.`,
        }).then(({ cara }) => (cara === 'dimulai' ? bukaTerminal(key) : undefined))
    } catch (e) {
      throw new HttpError(409, (e as Error).message)
    }
    return detailKerja(key)
  }
  if (aksi === 'panen') {
    // Panen catatan ke docs-site fleetify-ops (R-8.3); tanpa tulis = pratinjau.
    try {
      const h = panenKerja(key, {
        modul: typeof body.modul === 'string' ? body.modul : undefined,
        tulis: body.tulis === true,
      })
      return {
        rel: h.rel,
        modul: h.modul,
        baru: h.baru,
        berubah: h.berubah,
        cek: h.cek,
        isi: body.tulis === true ? undefined : h.isi,
      }
    } catch (e) {
      throw new HttpError(409, (e as Error).message)
    }
  }
  if (aksi === 'tunda') {
    tundaKerja(key, body.tunda !== false, String(body.alasan ?? ''))
    return detailKerja(key)
  }
  if (aksi === 'kabar') {
    // Hook Claude Code (UserPromptSubmit, Notification, Stop, SessionEnd) dari sesi tiket ini.
    const ev = String((body as { hook_event_name?: string }).hook_event_name ?? '')
    const k = kabarSesi(key, body as { hook_event_name?: string; message?: string })
    // Kerja selesai di slot 1/2 → langsung ke slot integrasi; review ◆B menyusul di sana.
    // Di luar respons: hook curl punya batas waktu pendek, penggabungan + migrasi lebih lama.
    if (k && (ev === 'Stop' || ev === 'SessionEnd'))
      setTimeout(() => {
        try {
          if (!integrasiOtomatis(key)) lanjutSetelahGerbang(key)
        } catch (e) {
          console.error(`integrasi otomatis ${key} gagal: ${(e as Error).message}`)
        }
      }, 0)
    return { ok: true }
  }
  if (aksi === 'fase') {
    const fase = String(body.fase ?? '') as FaseSesi
    const mode = (body.mode === 'latar' ? 'latar' : 'terminal') as ModeSesi
    if (!FASE_SESI.includes(fase)) throw new HttpError(400, `Fase tidak dikenal: ${fase}`)
    try {
      const { cara } = await jalankanFase(key, fase, mode, {
        teks: typeof body.teks === 'string' ? body.teks : undefined,
        port: config.port,
        model: typeof body.model === 'string' ? body.model : undefined,
      })
      if (mode === 'terminal' && cara === 'dimulai') await bukaTerminal(key)
    } catch (e) {
      throw new HttpError(502, (e as Error).message)
    }
    return detailKerja(key)
  }
  if (aksi === 'terminal') {
    try {
      await bukaTerminal(key)
    } catch (e) {
      throw new HttpError(502, (e as Error).message)
    }
    return { ok: true }
  }
  if (aksi === 'hentikan') {
    await hentikanSesi(key)
    await sesiTerkini(key)
    return detailKerja(key)
  }
  if (aksi === 'jawab') {
    // Jawaban Tams di panel → pertanyaan ditutup dan dicatat sebagai keputusan (R-5.1).
    const no = Number(body.id)
    const jawaban = String(body.jawaban ?? '')
    try {
      ubahDataCatatan(key, (d) => jawabPertanyaan(d, no, jawaban))
    } catch (e) {
      throw new HttpError(400, (e as Error).message)
    }
    return detailKerja(key)
  }
  if (aksi === 'potret') {
    const f = String(body.fase ?? '') as Fase
    if (!FASE.includes(f)) throw new HttpError(400, 'fase harus sebelum atau sesudah')
    if (current && ACTIVE.includes(current.result.status))
      throw new HttpError(409, 'Ada jalan skenario aktif; potret setelah jalan selesai')
    if (potretBerjalan) throw new HttpError(409, `Sedang memotret ${potretBerjalan}`)
    potretBerjalan = `${key} ${f}`
    try {
      await potretKerja(key, f, (l) => console.log(`Kerja ${key}: ${l}`))
    } catch (e) {
      throw new HttpError(409, (e as Error).message)
    } finally {
      potretBerjalan = null
    }
    return detailKerja(key)
  }
  if (aksi === 'plane') {
    // Menulis ke Qolab terlihat tim: panel mengirim konfirmasi: true hanya dari dialog yang disetujui.
    if (body.konfirmasi !== true) throw new HttpError(400, 'Butuh konfirmasi pengguna')
    if (adalahKerjaLokal(bacaKerja(key)))
      throw new HttpError(
        400,
        `${key} kerja lokal (tanpa tiket Qolab): tidak ada yang ditulis ke Qolab`,
      )
    try {
      if (body.jenis === 'komentar') await komentarKePlane(key, String(body.catatan ?? ''))
      else if (body.jenis === 'status') await statusKePlane(key, String(body.status ?? ''))
      else throw new HttpError(400, 'jenis harus komentar atau status')
    } catch (e) {
      if (e instanceof HttpError) throw e
      throw new HttpError(502, (e as Error).message)
    }
    return detailKerja(key)
  }
  throw new HttpError(404, 'Aksi kerja tidak dikenal')
}

/** Kerja lokal yang belum selesai, untuk bagian "Kerja lokal" di Tugas saya. */
function kerjaLokalAktif() {
  return daftarKerja()
    .filter((k) => adalahKerjaLokal(k) && k.tahap !== 'selesai')
    .map((k) => ({
      key: k.key,
      judul: k.judul,
      tahap: k.tahap,
      slot: k.slot ?? null,
      aktif: k.diperbarui_at,
    }))
}

type Handler = (body: Record<string, unknown>, url: URL) => Promise<unknown>
const routes: Record<string, Handler> = {
  'GET /api/config': async () => ({
    web_url: config.webUrl,
    tenant: config.tenantSlug,
    headed,
    scenarios_dir: path.relative(ROOT, config.scenariosDir),
    // Lapisan Pemeriksaan (docs/PEMERIKSAAN.md): false = V2_DATABASE_URL kosong, hasil "tidak dikonfigurasi".
    pemeriksaan: new Pemeriksa().dikonfigurasi,
    // Pemeriksaan UI: false = V2_DIR kosong atau tidak memuat Frontend/scripts/check-design.ts.
    pemeriksaan_ui: new PemeriksaUi().dikonfigurasi,
    v2_dir: config.v2Dir,
    // Sumber "Tugas saya" (Qolab): null = QOLAB_API_KEY kosong. Kunci `plane` dipertahankan untuk panel.
    plane: qolabDikonfigurasi()
      ? { url: config.qolab.webUrl, workspace: 'qolab', project: config.qolab.board }
      : null,
  }),
  'GET /api/scenarios': async () => {
    const semua = bacaSemua()
    return semua.map((b) => kartu(b, semua))
  },
  /** Galeri + alur modul: ringkasan per langkah jalan terakhir tiap skenario valid + kriteria tiket. */
  'GET /api/galeri': async () => {
    const jalan: Record<string, ReturnType<typeof ringkasJalan>> = {}
    const kunci = new Set<string>()
    for (const b of bacaSemua()) {
      if (!b.skenario) continue
      jalan[b.slug] = ringkasJalan(b.skenario, jalanPutusan(b.slug))
      for (const k of kunciTiket(b.skenario)) kunci.add(k)
    }
    return { jalan, tiket: Object.fromEntries([...kunci].map((k) => [k, infoTiket(k)])) }
  },
  /** Project › Modul: satu project Fleetify v2; modul = folder scenarios/<modul>/ dengan jumlah berkas. */
  'GET /api/project': async () => {
    const jumlah = new Map<string, number>()
    for (const b of bacaSemua()) jumlah.set(b.task, (jumlah.get(b.task) ?? 0) + 1)
    return {
      projects: PROJECTS.map((p) => ({ id: p.id, nama: p.nama, modul: modulProject(p, jumlah) })),
    }
  },
  /** Tugas saya dari Qolab, tiap tugas dengan skenario yang menautkan tiketnya. ?segarkan=1 lewati cache. */
  'GET /api/tugas': async (_b, url) => {
    if (!qolabDikonfigurasi()) return { dikonfigurasi: false, tugas: [], lokal: kerjaLokalAktif() }
    const semua = bacaSemua()
    let hasil: Awaited<ReturnType<typeof tugasSaya>>
    try {
      hasil = await tugasSaya(url.searchParams.get('segarkan') === '1')
    } catch (e) {
      throw new HttpError(502, (e as Error).message)
    }
    const kerja = new Map(daftarKerja().map((k) => [k.key, k]))
    return {
      dikonfigurasi: true,
      ...hasil,
      // Kerja tanpa tiket Qolab (BUG/REQ/FMS-0) yang belum selesai; kartunya menaut ke halaman Kerja.
      lokal: kerjaLokalAktif(),
      tugas: hasil.tugas.map((t) => ({
        ...t,
        // Tahap Kerja bila tiket sudah diambil (panel menampilkan chip tahap, bukan tombol Ambil).
        kerja: kerja.has(t.key)
          ? { tahap: kerja.get(t.key)?.tahap, aktif: kerja.get(t.key)?.diperbarui_at ?? null }
          : null,
        skenario: semua
          .filter((b) => b.skenario?.tiket.includes(t.key))
          .map((b) => ({
            slug: b.slug,
            judul: b.skenario?.judul ?? b.slug,
            task: b.task,
            alur: infoAlur(b, semua),
          })),
      })),
    }
  },
  /** Biaya token sprint (rentang tanggal YYYY-MM-DD): total USD dan per tiket, terbesar dulu. */
  'GET /api/biaya-sprint': async (_b, url) => {
    const dari = url.searchParams.get('dari') ?? ''
    const sampai = url.searchParams.get('sampai') ?? ''
    try {
      return ringkasBiayaSprint(rincianSprint(dari, sampai), bacaHarga())
    } catch (e) {
      throw new HttpError(400, (e as Error).message)
    }
  },
  'GET /api/kerja': async () => ({ kerja: daftarKerja() }),
  'GET /api/workspace': async () => susunWorkspace(),
  'GET /api/monitor': async () => bacaMonitor(),
  /** Ringkasan slot (hidup/mati server web+API) untuk sidebar; hanya cek port, tanpa git/psql. */
  'GET /api/slot-ringkas': async () => ({
    slot: semuaSlot().map((d) => ({
      n: d.n,
      portWeb: d.portWeb,
      ...portSlotHidup(d),
      chat: d.n === SLOT_CHAT,
    })),
  }),
  /** Dasbor operasional: tugas Qolab (cache), kerja, jalan, skenario, temuan, aktivitas. */
  'GET /api/dasbor': async () => {
    let tugas: TugasRingkas[] | null = null
    let tugasGalat: string | null = null
    if (qolabDikonfigurasi())
      try {
        const semua = bacaSemua()
        tugas = (await tugasSaya()).tugas.map((t) => ({
          ...t,
          skenario: semua.filter((b) => b.skenario?.tiket.includes(t.key)).map((b) => b.slug),
        }))
      } catch (e) {
        tugasGalat = (e as Error).message
      }
    else tugasGalat = 'Qolab belum dikonfigurasi'
    const semua = bacaSemua()
    const jumlah = new Map<string, number>()
    for (const b of semua) jumlah.set(b.task, (jumlah.get(b.task) ?? 0) + 1)
    const p = PROJECTS[0]
    const dasbor = susunDasbor({
      tugas,
      tugasGalat,
      kerja: daftarKerja().map((k) =>
        denganStatusTerkini(k, new Map((tugas ?? []).map((t) => [t.key, t.status]))),
      ),
      jalan: listRuns(),
      skenario: semua.map((b) => {
        const k = kartu(b, semua)
        return { slug: k.slug, task: k.task, valid: k.valid, status: k.status }
      }),
      modul: p ? modulProject(p, jumlah) : [],
      temuan: existsSync(config.temuanFile)
        ? bacaTemuan(readFileSync(config.temuanFile, 'utf8'))
        : [],
      adaCatatan: (key) =>
        formatDua(bacaKerja(key))
          ? !!bacaKerja(key).masalah
          : bacaBerkasKerja(key, 'catatan.md') !== null,
      memotret: potretBerjalan,
    })
    // MR yang sudah di-merge ke development memindah tiket ke langkah terakhir (K19).
    periksaMergeSemua()
    // Lajur tindakan (R-9.1): tiap kerja di satu lajur; Butuh kamu membawa aksi utamanya (R-5.2).
    const gabungan = bacaGabungan()
    const diGabungan = new Set(
      gabungan && !gabungan.merge
        ? gabungan.tiket.filter((t) => t.status !== 'dikeluarkan').map((t) => t.key)
        : [],
    )
    const posisi = daftarKerja().map((k) =>
      lajurKerja(
        k,
        {
          brief: periksaCatatanKerja(k.key, 'brief'),
          akhir: periksaCatatanKerja(k.key, 'akhir'),
        },
        diGabungan.has(k.key) ? gabungan?.branch : null,
      ),
    )
    const butirGabung = butuhGabungan(gabungan, calonGabungKerja().length)
    const di = (l: string) => posisi.filter((x) => x.lajur === l)
    const butuh = di('butuh').map((x) => x.butuh)
    const semuaKerja = daftarKerja()
    const bekerja = semuaKerja
      .filter((k) => k.sesi?.status === 'bekerja')
      .map((k) => ({
        key: k.key,
        judul: k.judul,
        fase: k.sesi?.fase,
        mode: k.sesi?.mode,
        at: k.sesi?.at,
        slot: k.slot ?? null,
      }))
    const ditunda = di('ditunda').map((x) => ({ key: x.key, judul: x.judul, alasan: x.alasan }))
    // Strip mini: slot (pemakai, server, sesi) dan ringkasan komputer (R-9.1, R-7.9).
    const pemakai = pemakaiSlot()
    const slotMini = semuaSlot().map((d) => {
      // Strip hanya butuh hidup/mati server: portSlotHidup melewati git status dan psql keadaanSlot
      // (±0,7 dtk untuk 3 slot) dengan hasil yang sama untuk api/web.
      const k = portSlotHidup(d)
      const p = pemakai.get(d.n) ?? []
      const sesi =
        p.map((x) => semuaKerja.find((y) => y.key === x.key)?.sesi?.status).find(Boolean) ?? null
      return {
        n: d.n,
        antre: antreanSlot(semuaKerja, d.n).length,
        pemakai: p.map((x) => x.key),
        api: k.api,
        web: k.web,
        sesi,
        chat: d.n === SLOT_CHAT,
      }
    })
    const km = bacaKomputer(semuaSlot().map((d) => [`Slot ${d.n}`, d.worktree]))
    const angka = {
      butuh: butuh.length + (butirGabung ? 1 : 0),
      slotTerpakai: slotMini.filter((x) => x.pemakai.length).length,
      ciMerah: semuaKerja.filter((k) => k.tahap !== 'selesai' && k.gerbang?.ci?.hasil === 'gagal')
        .length,
      menungguMerge: semuaKerja.filter((k) => k.push && !k.merge && k.tahap !== 'selesai').length,
      antre: di('antre').length,
    }
    return {
      ...dasbor,
      metrik: semuaMetrik(),
      butuhKamu: butuh,
      butuhGabungan: butirGabung,
      aiBekerja: bekerja,
      pihakLain: di('pihak-lain').map((x) => ({ key: x.key, judul: x.judul, alasan: x.alasan })),
      antre: di('antre').map((x) => ({ key: x.key, judul: x.judul })),
      antreanTertahan: antreanTertahan(
        semuaKerja,
        (k) => posisi.find((x) => x.key === k.key)?.butuh ?? null,
        Date.now(),
      ),
      ditunda,
      angka,
      mini: {
        slot: slotMini,
        komputer: {
          beban: km.cpu.beban,
          core: km.cpu.core,
          memoriBebas: km.memori.bebasPersen,
          diskSisa: km.disk.sisaGiB,
          peringatan: km.peringatan.length,
        },
      },
    }
  },
  'GET /api/state': async () => ({ ...snapshot(), logs }),
  'GET /api/runs': async (_b, url) => listRuns(url.searchParams.get('scenario') || undefined),
  'GET /api/catatan-ai': async (_b, url) => catatanAi(url.searchParams.get('task') || undefined),
  'POST /api/prepare': async (body) => {
    const run = await mulaiJalan(String(body.scenario ?? ''), {
      speed: Number(body.speed ?? 1),
      fromRun: typeof body.from_run === 'string' ? body.from_run : undefined,
      autostart:
        body.autostart_step === undefined
          ? undefined
          : Math.max(0, Number(body.autostart_step) - 1),
    })
    antrean = []
    antreanTotal = 0
    return { run_id: run.runId }
  },
  'POST /api/queue': async (body) => {
    const task = String(body.task ?? '')
    // Urutan grup: alur lurus dulu, lalu belokan menurut titik beloknya.
    const slugs = urutAlur(bacaSemua().filter((b) => b.task === task && b.skenario)).map(
      (b) => b.slug,
    )
    if (!slugs.length) throw new HttpError(400, `Tidak ada skenario valid di modul ${task}`)
    const [first, ...rest] = slugs
    await mulaiJalan(first as string, { speed: Number(body.speed ?? 1), autostart: 0 })
    antrean = rest
    antreanTotal = slugs.length
    broadcast('state', snapshot())
    return { antrean: slugs }
  },
  'POST /api/start': async (body) => {
    const run = requireRun()
    if (run.result.status !== 'siap')
      throw new HttpError(409, `Jalan belum siap (status ${run.result.status})`)
    const from = Math.max(0, Number(body.from_step ?? 1) - 1)
    if (from > 0 && !run.result.data_from && !run.sk.langkah[from]?.capai)
      throw new HttpError(
        400,
        `Langkah ${from + 1} tidak punya capai; siapkan data dari jalan yang berhenti sebelum langkah ini`,
      )
    run.start({ from }).catch((e: Error) => run.log(`GALAT: ${e.message}`))
    return { ok: true }
  },
  'POST /api/pause': async () => {
    requireRun().pause()
    return { ok: true }
  },
  'POST /api/resume': async () => {
    requireRun().resume()
    return { ok: true }
  },
  'POST /api/step': async () => {
    requireRun().step()
    return { ok: true }
  },
  'POST /api/stop': async () => {
    antrean = []
    await requireRun().stop()
    return { ok: true }
  },
  'POST /api/speed': async (body) => {
    const run = requireRun()
    run.setSpeed(body.speed)
    return { speed: run.ctl.speed }
  },
  /** Tuas "Tampilkan jendela browser": berlaku untuk jalan berikutnya (jalan aktif tidak berganti jendela). */
  'POST /api/jendela': async (body) => {
    headed = body.tampil === true
    console.log(
      `Jendela browser skenario: ${headed ? 'tampil' : 'tersembunyi (headless)'} untuk jalan berikutnya`,
    )
    broadcast('state', snapshot())
    return { headed }
  },
  'POST /api/jeda-tiap-langkah': async (body) => {
    jedaTiapLangkah = body.nyala === true
    current?.ctl.setJedaTiapLangkah(jedaTiapLangkah)
    broadcast('state', snapshot())
    return { nyala: jedaTiapLangkah }
  },
  /** Tampilan aplikasi (ukuran laptop + skala) untuk jalan berikutnya. */
  'POST /api/tampilan': async (body) => {
    try {
      tampilanJalan = bacaTampilan(body.ukuran, body.skala)
      if (body.mutu !== undefined) mutuLangsung = bacaMutu(body.mutu, mutuLangsung)
    } catch (e) {
      throw new HttpError(400, (e as Error).message)
    }
    // Mutu tampilan langsung berlaku seketika juga untuk jalan yang sedang diputar.
    await current?.aturLangsung({ mutu: mutuLangsung })
    broadcast('state', snapshot())
    return { tampilan: tampilanJalan, mutu_langsung: mutuLangsung }
  },
  /** Area tampil panel (CSS px) × devicePixelRatio: batas ukuran bingkai screencast mode Tajam. */
  'POST /api/layar-panel': async (body) => {
    const l = bacaLayar(body)
    if (!l) throw new HttpError(400, 'w, h, dpr harus angka positif')
    const sama =
      layarPanel && layarPanel.w === l.w && layarPanel.h === l.h && layarPanel.dpr === l.dpr
    layarPanel = l
    if (!sama) {
      console.log(`Layar panel ${l.w}×${l.h} @${l.dpr}x (batas bingkai tampilan langsung)`)
      await current?.aturLangsung({ layar: l })
    }
    return { layar: layarPanel }
  },
  /** Riwayat di disk: ukuran tiap jalan, total, setelan retensi, jalan yang sedang berjalan. */
  'GET /api/riwayat': async () => {
    const runs = daftarJalanDisk(config.runsDir)
    return {
      runs,
      total: runs.reduce((a, j) => a + j.ukuran, 0),
      total_trace: runs.reduce((a, j) => a + j.ukuran_trace, 0),
      retensi: bacaRetensi(BERKAS_RETENSI),
      aktif: [...jalanAktif()],
    }
  },
  /** Hapus jalan (butuh konfirmasi: true dari dialog panel). Jalan aktif dan path di luar runs/ ditolak. */
  'POST /api/riwayat/hapus': async (body) => hapusBanyak(body, 'jalan'),
  'POST /api/riwayat/hapus-trace': async (body) => hapusBanyak(body, 'trace'),
  'POST /api/riwayat/retensi': async (body) => {
    const r = normalRetensi(body as Record<string, unknown>)
    mkdirSync(config.cacheDir, { recursive: true })
    writeFileSync(BERKAS_RETENSI, JSON.stringify(r, null, 2))
    return { retensi: r }
  },
  /** Pratinjau retensi dengan setelan sekarang (tanpa menghapus). */
  'GET /api/riwayat/rencana-retensi': async () =>
    rencanaRetensi(
      daftarJalanDisk(config.runsDir),
      { ...bacaRetensi(BERKAS_RETENSI), aktif: true },
      jalanAktif(),
    ),
  'POST /api/finding': async (body) => {
    const jenis = String(body.jenis ?? 'bug')
    if (!JENIS_TEMUAN.includes(jenis as JenisTemuan))
      throw new HttpError(400, 'Jenis temuan tidak sah')
    return requireRun().finding(jenis as JenisTemuan, body.note)
  },
  'POST /api/open': async (body) => {
    const b = bacaSatu(String(body.slug ?? ''))
    const cmd =
      process.platform === 'darwin'
        ? ['open', '-t', b.abs]
        : process.platform === 'win32'
          ? ['cmd', '/c', 'start', '', b.abs]
          : ['xdg-open', b.abs]
    const editor = Bun.which('code') ? ['code', '-g', b.abs] : cmd
    Bun.spawn(editor, { stdio: ['ignore', 'ignore', 'ignore'] })
    return { ok: true }
  },
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', `http://${HOST}:${config.port}`)
  if (!dariLaptop(req)) {
    if (!LAN) return send(res, 403, { error: 'Hanya dari laptop' })
    const q = url.searchParams.get('kunci')
    if (q === KUNCI_LAN) {
      res.writeHead(302, {
        'set-cookie': `kunci=${KUNCI_LAN}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${req.headers['cf-ray'] ? '; Secure' : ''}`,
        location: '/',
      })
      return res.end()
    }
    if (!TANPA_KUNCI && kunciCookie(req) !== KUNCI_LAN)
      return send(res, 401, { error: 'Buka tautan berkunci dari laptop' })
    // Dari luar laptop panel BACA-SAJA: semua selain GET/HEAD ditolak, bukan hanya daftar aksi
    // berdampak (daftar mudah tertinggal saat endpoint tulis baru ditambah).
    if (!BEBAS && !aksesBacaSaja(req.method, url.pathname))
      return send(res, 403, { error: 'Panel baca-saja dari luar laptop' })
  }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html'))
    return send(res, 200, readFileSync(PANEL, 'utf8'), 'text/html; charset=utf-8')
  const aset = req.method === 'GET' ? url.pathname.match(ASET_PANEL)?.[1] : undefined
  if (aset) {
    const file = path.join(PANEL_DIR, aset)
    if (!existsSync(file)) return send(res, 404, { error: 'Tidak ada' })
    return send(res, 200, readFileSync(file), TYPES[path.extname(file)] ?? 'text/plain')
  }
  if (req.method === 'GET' && (url.pathname === '/events' || url.pathname === '/live')) {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      connection: 'keep-alive',
    })
    const live = url.pathname === '/live'
    if (live) {
      if (lastFrame) res.write(`event: frame\ndata: ${lastFrame}\n\n`)
      liveClients.add(res)
    } else {
      res.write(`event: state\ndata: ${JSON.stringify(snapshot())}\n\n`)
      clients.add(res)
    }
    const ping = setInterval(() => res.write(': ping\n\n'), PING_MS)
    req.on('close', () => {
      clearInterval(ping)
      clients.delete(res)
      liveClients.delete(res)
    })
    return
  }
  if (req.method === 'GET' && url.pathname.startsWith('/runs/')) {
    const file = path.resolve(
      config.runsDir,
      decodeURIComponent(url.pathname.slice('/runs/'.length)),
    )
    if (!file.startsWith(config.runsDir + path.sep) || !existsSync(file))
      return send(res, 404, { error: 'Tidak ada' })
    return send(
      res,
      200,
      readFileSync(file),
      TYPES[path.extname(file)] ?? 'application/octet-stream',
    )
  }
  if (req.method === 'GET' && url.pathname.startsWith('/kerja/')) {
    const file = path.resolve(KERJA_DIR, decodeURIComponent(url.pathname.slice('/kerja/'.length)))
    if (!file.startsWith(KERJA_DIR + path.sep) || !existsSync(file))
      return send(res, 404, { error: 'Tidak ada' })
    return send(
      res,
      200,
      readFileSync(file),
      TYPES[path.extname(file)] ?? 'application/octet-stream',
    )
  }
  const ms = url.pathname.match(/^\/api\/slot\/(\d)\/([a-z]+)$/)
  if (ms?.[1] && ms[2]) return send(res, 200, await ruteSlot(req, Number(ms[1]), ms[2]))
  const mp = url.pathname.match(/^\/api\/tugas\/([A-Z]+-\d+)\/pratinjau$/)
  if (req.method === 'GET' && mp?.[1]) {
    if (!qolabDikonfigurasi()) throw new HttpError(400, 'Qolab belum dikonfigurasi')
    try {
      return send(
        res,
        200,
        await pratinjauTiket(mp[1], { segarkan: url.searchParams.get('segarkan') === '1' }),
      )
    } catch (e) {
      throw new HttpError(502, (e as Error).message)
    }
  }
  // Drag kartu di papan Tugas saya: satu-satunya penulisan Qolab dari halaman itu; wajib konfirmasi dialog.
  const mpn = url.pathname.match(/^\/api\/tugas\/([A-Z]+-\d+)\/pindah-qolab$/)
  if (req.method === 'POST' && mpn?.[1]) {
    const b = await readBody(req)
    if (b.konfirmasi !== true) throw new HttpError(400, 'Butuh konfirmasi pengguna')
    if (!qolabDikonfigurasi()) throw new HttpError(400, 'Qolab belum dikonfigurasi')
    const status = String(b.status ?? '').trim()
    if (!status) throw new HttpError(400, 'status wajib diisi')
    try {
      return send(res, 200, await pindahStatusKunci(mpn[1], status))
    } catch (e) {
      throw new HttpError(502, (e as Error).message)
    }
  }
  const mg = url.pathname.match(/^\/api\/gabung(?:\/([a-z]+))?$/)
  if (mg) return send(res, 200, await ruteGabung(req, mg[1] ?? null))
  const mk = url.pathname.match(/^\/api\/kerja\/([A-Z]+-\d+)(?:\/([a-z]+))?$/)
  if (mk?.[1]) return send(res, 200, await rutekerja(req, mk[1], mk[2] ?? null))
  let m = url.pathname.match(/^\/api\/scenarios\/([a-z0-9-]+)$/)
  if (req.method === 'GET' && m?.[1]) return send(res, 200, detail(bacaSatu(m[1])))
  m = url.pathname.match(/^\/api\/tonton\/([a-z0-9-]+)$/)
  if (req.method === 'GET' && m?.[1])
    return send(res, 200, dataTonton(m[1], url.searchParams.get('run')))
  m = url.pathname.match(/^\/api\/runs\/([a-z0-9-]+\/[0-9T-]+)\/galat$/)
  if (req.method === 'GET' && m?.[1]) {
    const langkah = Number(url.searchParams.get('langkah'))
    return send(res, 200, {
      teks: teksGalatUntukChat(
        readRun(m[1]),
        Number.isInteger(langkah) && langkah > 0 ? langkah : undefined,
      ),
    })
  }
  m = url.pathname.match(/^\/api\/runs\/([a-z0-9-]+\/[0-9T-]+)$/)
  if (req.method === 'GET' && m?.[1]) {
    const r = readRun(m[1])
    const dataFile = path.join(config.runsDir, m[1], 'data.json')
    return send(res, 200, {
      ...r,
      data: existsSync(dataFile) ? JSON.parse(readFileSync(dataFile, 'utf8')) : null,
      laporan_data: susunDataLaporan(r),
    })
  }
  const handler = routes[`${req.method} ${url.pathname}`]
  if (!handler) return send(res, 404, { error: 'Rute tidak ada' })
  const body = req.method === 'POST' ? await readBody(req) : {}
  return send(res, 200, await handler(body, url))
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e: Error) =>
    send(res, e instanceof HttpError ? e.status : 500, { error: e.message }),
  )
})

// Berkas JSON baru atau berubah: beri tahu panel supaya daftar dimuat ulang.
let watchTimer: ReturnType<typeof setTimeout> | null = null
if (existsSync(config.scenariosDir))
  watch(config.scenariosDir, { recursive: true }, () => {
    if (watchTimer) clearTimeout(watchTimer)
    watchTimer = setTimeout(() => broadcast('scenarios', Date.now()), 300)
  })

server.listen(config.port, LAN && !TUNNEL ? '0.0.0.0' : HOST, () => {
  // Monitor perangkat Workspace: sampel tiap ±3 detik ke buffer cincin (baca-saja lewat /api/monitor).
  mulaiMonitor(() => semuaSlot().map((d) => [d.n, d.worktree]))
  // Isi cache Tugas saya sejak awal: laporan Kerja dan Dashboard memakai status Qolab terkini.
  if (qolabDikonfigurasi()) tugasSaya().catch(() => {})
  console.log(
    `Scenario Runner Fleetify: http://127.0.0.1:${config.port} (${headed ? 'headed' : 'headless'}) · ${config.webUrl} · tenant ${config.tenantSlug}`,
  )
  if (TUNNEL)
    console.log(
      `Tunnel (${BEBAS ? 'BEBAS: aksi tulis diizinkan' : 'baca-saja'}): arahkan cloudflared ke http://127.0.0.1:${config.port}, lalu buka sekali dari HP: https://<host-tunnel>/?kunci=${KUNCI_LAN}`,
    )
  else if (LAN)
    for (const a of Object.values(networkInterfaces()).flat())
      if (a && a.family === 'IPv4' && !a.internal)
        console.log(`HP (Wi-Fi sama): http://${a.address}:${config.port}/?kunci=${KUNCI_LAN}`)
})

const shutdown = async () => {
  const active = !!current && ACTIVE.includes(current.result.status)
  if (active) await current?.stop()
  setTimeout(
    async () => {
      await closeSharedBrowser()
      process.exit(0)
    },
    active ? SHUTDOWN_GRACE_MS : 0,
  )
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

/**
 * Sesi latar berakhir saat menunggu gerbang yang masih berjalan (gerbang > batas 10 menit satu
 * perintah). Tunggu proses gerbang tiket itu selesai (maks 45 menit), lalu lanjutkan sesinya.
 */
const menungguGerbang = new Set<string>()
function lanjutSetelahGerbang(key: string) {
  if (menungguGerbang.has(key)) return
  const jalan = () => Bun.spawnSync(['pgrep', '-f', `kerja.ts gerbang ${key} `]).exitCode === 0
  if (!jalan()) return
  menungguGerbang.add(key)
  const mulai = Date.now()
  const t = setInterval(() => {
    if (jalan() && Date.now() - mulai < 45 * 60_000) return
    clearInterval(t)
    menungguGerbang.delete(key)
    jalankanFase(key, 'lanjut', 'latar', {
      port: config.port,
      teks: `Gerbang yang tadi kamu tunggu sudah selesai; hasilnya ada di "bun run kerja lihat ${key}" (gerbang.fokus) dan log kerja/${key}/gerbang/. Jangan menjalankan gerbang lagi kecuali ada perubahan kode baru. Lanjutkan dari langkah setelah gerbang sampai catatan akhir ✓.`,
    }).catch((e) => console.error(`lanjut ${key} gagal: ${(e as Error).message}`))
  }, 20_000)
}
