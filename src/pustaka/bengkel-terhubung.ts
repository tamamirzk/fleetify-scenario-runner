// Aksi pustaka Bengkel Terhubung (SVM): klien (tenant MBL) dan bengkel (tenant Demo) lintas tenant.
// Persona dua tenant: `mbl.*` = klien, `demo.*` = bengkel (core/personas.ts, awalan = slug tenant).
// Yang belum ada di v2 dan karenanya disiapkan di belakang layar: intake Order di sisi bengkel
// (`bengkel-terima`), serta worker yang mengantar event lintas tenant (`bengkel-antar`).
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { config, ROOT } from '../core/config.ts'
import { dbUrlDariBackend } from '../core/db.ts'
import { PERSONA_IDS } from '../core/personas.ts'
import type { BaseCtx, Body } from '../core/types.ts'
import { api } from './types.ts'

const persona = z.enum(PERSONA_IDS)
const id = z.string().min(1)
const SKRIP = path.join(ROOT, 'src/pustaka/aset/bengkel-backend.ts')

function backendDir(): string {
  const dir = config.v2BackendDir
  if (!dir || !existsSync(path.join(dir, '.env')))
    throw new Error('Folder Backend slot tidak ditemukan (jalankan dengan --slot n)')
  // Pagar yang sama dengan aksi DB lain: hanya DB lokal.
  if (!dbUrlDariBackend(dir)) throw new Error('MIGRATE_DATABASE_URL tidak ada di .env Backend')
  return dir
}

/** Jalankan skrip Backend (bun, cwd = Backend) dan ambil JSON di baris `HASIL`. */
function skripBackend(ctx: BaseCtx, perintah: Record<string, unknown>): Body {
  try {
    const out = execFileSync('bun', [SKRIP, JSON.stringify(perintah)], {
      cwd: backendDir(),
      encoding: 'utf8',
      timeout: 120_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const baris = out.split('\n').find((l) => l.startsWith('HASIL '))
    if (!baris) throw new Error(`Skrip Backend tanpa HASIL: ${out.slice(-300)}`)
    return JSON.parse(baris.slice(6))
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string }
    const galat = `${err.stderr ?? ''}${err.stdout ?? ''}`
      .split('\n')
      .find((l) => l.startsWith('GALAT '))
    ctx.log(`Skrip Backend gagal: ${galat ?? err.message}`)
    throw new Error(galat?.slice(6) ?? err.message)
  }
}

/** Perusahaan bengkel terhubung berdasarkan nama, dari pilihan bengkel klien. */
async function cariBengkel(ctx: BaseCtx, nama: string): Promise<Body> {
  const rc = await ctx.as('mbl.planner')
  const opts = ctx.ok(await ctx.api.get(rc, '/work-orders/workshop-options'), 'pilihan bengkel')
  const v = (opts.vendors ?? []).find((x: Body) => x.name === nama)
  if (!v) throw new Error(`Bengkel ${nama} belum ada di pilihan bengkel klien`)
  return v
}

export const bengkelHubungkan = api({
  ringkasan:
    'Siapkan hubungan klien (MBL) dengan bengkel (Demo) lewat API Backoffice (idempoten): modul Bengkel Eksternal aktif di dua perusahaan dan Demo terdaftar sebagai vendor MBL. Gagal bila bengkel belum berstatus Terhubung.',
  hasil: '{ bengkel_id, bengkel }',
  argumen: z.object({ bengkel: z.string().default('Demo Fleet Co.') }).strict(),
  urai: () => 'Hubungkan klien dengan bengkel (di belakang layar)',
  async jalankan(ctx, a) {
    const owner = await ctx.lib.apiOwner()
    try {
      const mods = ctx.lib.rows(ctx.ok(await ctx.api.get(owner, '/platform/modules'), 'modul'))
      const modul = mods.find((m) => m.key === 'workshop_external')
      if (!modul) throw new Error('Modul workshop_external tidak ada di server ini')
      const klien = await ctx.lib.tenantCompanyId(owner, ctx.lib.slugPersona('mbl.planner'))
      const bengkel = await ctx.lib.tenantCompanyId(owner, ctx.lib.slugPersona('demo.client'))
      for (const cid of [klien, bengkel]) {
        const ada = ctx.lib
          .rows(ctx.ok(await ctx.api.get(owner, `/platform/companies/${cid}/modules`), 'modul'))
          .map((m) => m.id)
        if (!ada.includes(modul.id))
          ctx.ok(
            await ctx.api.send(owner, 'PUT', `/platform/companies/${cid}/modules`, {
              module_ids: [...ada, modul.id],
            }),
            'aktifkan modul Bengkel Eksternal',
          )
      }
      const vendors = ctx.lib.rows(
        ctx.ok(await ctx.api.get(owner, `/platform/companies/${klien}/vendors`), 'vendor'),
      )
      if (!vendors.some((v) => v.vendor_company_id === bengkel))
        ctx.ok(
          await ctx.api.send(owner, 'POST', `/platform/companies/${klien}/vendors`, {
            vendor_company_id: bengkel,
            note: 'Skenario Bengkel Terhubung',
          }),
          'daftarkan vendor',
        )
    } finally {
      await owner.dispose()
    }
    const v = await cariBengkel(ctx, a.bengkel)
    if (!v.connected) throw new Error(`${a.bengkel} terdaftar tetapi belum berstatus Terhubung`)
    ctx.log(`${v.name} Terhubung`)
    return { bengkel_id: v.company_id, bengkel: v.name }
  },
})

export const bengkelTiket = api({
  ringkasan:
    'Buat unit baru (jenis DT-014) di tenant klien, laporkan tiketnya, lalu setujui (di belakang layar), siap dijadikan Order untuk bengkel terhubung.',
  hasil: '{ tiket_id, tiket_nomor, unit, unit_id }',
  dokumen: (h) => [
    { tabel: 'vehicle_complaints', where: { id: (h as { tiket_id: string }).tiket_id } },
  ],
  argumen: z
    .object({
      sebagai: persona.default('mbl.mcr'),
      penyetuju: persona.default('mbl.dispatcher'),
      judul: z.string().min(3),
      deskripsi: z.string().min(3).default('Disiapkan Scenario Runner untuk skenario bengkel.'),
      unit: z
        .string()
        .optional()
        .describe('nomor lambung unit yang sudah ada; kosong = buat unit baru SVM-<stempel>'),
    })
    .strict(),
  urai: () => 'Laporkan dan setujui tiket (di belakang layar)',
  async jalankan(ctx, a) {
    const pel = await ctx.as(a.sebagai)
    // Tiap jalan memakai unit baru (jenis sama dengan DT-014), supaya tidak bertabrakan dengan
    // Order terbuka sisa jalan lain di slot ini.
    let veh: Body
    if (a.unit) veh = await ctx.kit.findVehicle(pel, a.unit)
    else {
      const sup = await ctx.as('mbl.superintendent')
      const acuan = await ctx.kit.findVehicle(sup, 'DT-014')
      veh = ctx.ok(
        await ctx.api.send(sup, 'POST', '/fleet/vehicles', {
          lambung_id: `SVM-${ctx.stempel.slice(-6)}`,
          status: 'ACTIVE',
          meter_type: 'KM',
          current_odometer: 1000,
          asset_type_id: acuan.asset_type_id,
          vehicle_type_id: acuan.vehicle_type_id,
          location_id: acuan.location_id,
        }),
        'unit baru',
      )
    }
    const t = ctx.ok(
      await ctx.api.send(pel, 'POST', '/work-orders/complaints', {
        vehicle_id: veh.id,
        location_id: veh.location_id ?? veh.location?.id ?? null,
        title: a.judul,
        description: a.deskripsi,
        attributes: { location: 'Workshop Site Alpha' },
        attachments: [{ name: 'unit.jpg', url: ctx.kit.photoUrl('unit') }],
      }),
      'buat tiket',
    )
    const url = `/approval/requests/for-document?document_type=VEHICLE_COMPLAINT&document_id=${t.id}`
    const req = (await ctx.api.get(pel, url)).body?.data
    if (req?.status === 'PENDING')
      ctx.ok(
        await ctx.api.send(await ctx.as(a.penyetuju), 'POST', `/approval/requests/${req.id}/act`, {
          decision: 'APPROVE',
          note: 'Uji skenario',
        }),
        'setujui tiket',
      )
    ctx.log(`Tiket ${t.complaint_number} untuk ${veh.lambung_id}`)
    return {
      tiket_id: t.id,
      tiket_nomor: t.complaint_number,
      unit: veh.lambung_id ?? veh.license_number,
      unit_id: veh.id,
    }
  },
})

export const bengkelTerima = api({
  pengecualianDb: true,
  ringkasan:
    'PENGECUALIAN DB (pengganti intake sisi bengkel yang belum ada di v2): buat Order di tenant bengkel yang ditautkan ke Order klien, balas kiriman dengan Diterima, dan antar event. Butuh folder Backend slot.',
  hasil: '{ bengkel_order_id, bengkel_order_nomor }',
  dokumen: (h) => [
    { tabel: 'orders', where: { id: (h as { bengkel_order_id: string }).bengkel_order_id } },
  ],
  argumen: z
    .object({ order: id.describe('id Order klien'), bengkel: z.string().default('Demo Fleet Co.') })
    .strict(),
  urai: () => 'Bengkel menerima kiriman (di belakang layar)',
  async jalankan(ctx, a) {
    const v = await cariBengkel(ctx, a.bengkel)
    const h = skripBackend(ctx, { cmd: 'terima', pesananKlien: a.order, bengkel: v.company_id })
    ctx.log(`Order bengkel ${h.orderBengkelNomor}`)
    return { bengkel_order_id: h.orderBengkelId, bengkel_order_nomor: h.orderBengkelNomor }
  },
})

export const bengkelAntar = api({
  pengecualianDb: true,
  ringkasan:
    'PENGECUALIAN DB (pengganti worker yang tidak menyala di slot): antar semua event lintas tenant yang tertunda dan, dengan `sapu`, sapu status serta progres WO bengkel eksternal ke penawaran klien. Butuh folder Backend slot.',
  hasil: '{ diproses, tertahan }',
  argumen: z.object({ sapu: z.boolean().default(false) }).strict(),
  urai: (a) =>
    a.sapu
      ? 'Sinkronkan status dan progres bengkel (di belakang layar)'
      : 'Antar event antar perusahaan (di belakang layar)',
  async jalankan(ctx, a) {
    const h = skripBackend(ctx, { cmd: 'antar', sweep: a.sapu })
    ctx.log(`event diantar ${h.diproses}, tertahan ${h.tertahan}`)
    return { diproses: h.diproses, tertahan: h.tertahan }
  },
})

const BARIS = z
  .object({
    nama: z.string().min(2),
    harga: z.number().int().positive().describe('harga jual bengkel (Rp)'),
    jumlah: z.number().positive().default(1),
  })
  .strict()

export const bengkelPenawaran = api({
  ringkasan:
    'Bengkel menyusun draf penawaran kelas Klien (baris Jasa) untuk Order bengkel; dengan `kirim` langsung dikirim ke klien (pra-cek deposit bengkel berlaku).',
  hasil: '{ id, nomor, status, total }',
  dokumen: (h) => [{ tabel: 'work_order_offers', where: { id: (h as { id: string }).id } }],
  argumen: z
    .object({
      sebagai: persona.default('demo.client'),
      order: id.describe('id Order bengkel'),
      baris: z.array(BARIS).min(1),
      catatan: z.string().default('Penawaran bengkel untuk klien'),
      kirim: z.boolean().default(false),
    })
    .strict(),
  urai: (a) =>
    a.kirim ? 'Bengkel mengirim penawaran ke klien' : 'Bengkel menyusun draf penawaran',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const o = ctx.ok(
      await ctx.api.send(rc, 'POST', `/work-orders/orders/${a.order}/issue-offer`, {
        note: a.catatan,
        tax_enabled: false,
        offer_class: 'CLIENT',
        lines: a.baris.map((b) => ({
          item_kind: 'JASA',
          item_name: b.nama,
          quantity: b.jumlah,
          unit_price_rupiah: String(b.harga),
        })),
      }),
      'terbitkan penawaran',
    )
    let hasil = o
    if (a.kirim)
      hasil = ctx.ok(
        await ctx.api.send(rc, 'POST', `/work-orders/offers/${o.id}/submit`, {}),
        'kirim penawaran',
      )
    return {
      id: hasil.id,
      nomor: hasil.offer_number,
      status: hasil.status,
      total: hasil.total_rupiah,
    }
  },
})

/** Penawaran proyeksi di Order klien (from_workshop). */
async function proyeksi(ctx: BaseCtx, who: z.infer<typeof persona>, order: string): Promise<Body> {
  const rc = await ctx.as(who)
  const list = ctx.lib.rows(
    ctx.ok(await ctx.api.get(rc, `/work-orders/orders/${order}/offers`), 'penawaran Order klien'),
  )
  return list.filter((o) => o.from_workshop).at(-1)
}

export const bengkelProyeksi = api({
  ringkasan:
    'Baca penawaran bengkel di Order klien (salinan baca-saja). Dengan `harusStatus`/`harusWo`/`bisaVerifikasi` gagal bila belum sesuai; `tunggu` mengulang sampai sesuai (maks ± 30 dtk).',
  hasil: '{ id, status, wo, spk, status_wo, bisa_verifikasi, progres_item }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      order: id.describe('id Order klien'),
      harusStatus: z.string().optional().describe('status penawaran, mis. SUBMITTED / APPROVED'),
      harusWo: z.boolean().optional().describe('nomor WO bengkel sudah sampai'),
      harusStatusWo: z.string().optional().describe('status WO bengkel yang diproyeksikan'),
      harusProgres: z.boolean().optional().describe('progres per item sudah sampai'),
      bisaVerifikasi: z.boolean().optional(),
      sapu: z.boolean().default(false).describe('sapu + antar event sebelum membaca'),
    })
    .strict(),
  urai: () => 'Baca penawaran bengkel di Order klien',
  async jalankan(ctx, a) {
    if (a.sapu) skripBackend(ctx, { cmd: 'antar', sweep: true })
    let p: Body = null
    let galat = ''
    for (let i = 0; i < 6; i++) {
      p = await proyeksi(ctx, a.sebagai, a.order)
      const w = p?.external_work
      galat = ''
      if (!p) galat = 'penawaran bengkel belum sampai di Order klien'
      else if (a.harusStatus && p.status !== a.harusStatus)
        galat = `status penawaran ${p.status}, bukan ${a.harusStatus}`
      else if (a.harusWo && !w?.wo_number) galat = 'nomor WO bengkel belum sampai'
      else if (a.harusStatusWo && w?.status !== a.harusStatusWo)
        galat = `status WO ${w?.status}, bukan ${a.harusStatusWo}`
      else if (a.harusProgres && !(w?.progress?.parts ?? []).length)
        galat = 'progres per item belum sampai'
      else if (a.bisaVerifikasi !== undefined && Boolean(w?.can_verify) !== a.bisaVerifikasi)
        galat = `can_verify ${w?.can_verify}`
      if (!galat) break
      if (a.sapu) skripBackend(ctx, { cmd: 'antar', sweep: true })
      await new Promise((r) => setTimeout(r, 5000))
    }
    if (galat) throw new Error(galat)
    const w = p.external_work
    return {
      id: p.id,
      status: p.status,
      wo: w?.wo_number ?? null,
      spk: w?.spk_number ?? null,
      status_wo: w?.status ?? null,
      bisa_verifikasi: Boolean(w?.can_verify),
      progres_item: (w?.progress?.parts ?? []).length,
    }
  },
})

export const bengkelWo = api({
  ringkasan:
    'Baca WO bengkel yang terbit dari penawaran yang disetujui klien (milik Order bengkel); mengulang sebentar bila event belum diantar.',
  hasil: '{ id, nomor, spk, status, billing }',
  dokumen: (h) => [{ tabel: 'work_orders', where: { id: (h as { id: string }).id } }],
  argumen: z
    .object({
      sebagai: persona.default('demo.client'),
      order: id.describe('id Order bengkel'),
      harusStatus: z.string().optional().describe('status WO yang diharapkan, mis. COMPLETED'),
    })
    .strict(),
  urai: () => 'Baca WO bengkel',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    for (let i = 0; i < 6; i++) {
      const o = ctx.ok(await ctx.api.get(rc, `/work-orders/order-list/${a.order}`), 'Order bengkel')
      const wo = (o.work_orders ?? [])[0]
      if (wo) {
        const d = ctx.ok(await ctx.api.get(rc, `/work-orders/orders/${wo.id}`), 'WO bengkel')
        if (a.harusStatus && d.status !== a.harusStatus) {
          await new Promise((r) => setTimeout(r, 2000))
          if (i < 5) continue
          throw new Error(`Status WO ${d.status}, bukan ${a.harusStatus}`)
        }
        return {
          id: wo.id,
          nomor: wo.wo_number,
          spk: wo.spk_number,
          status: d.status,
          billing: d.billing_mode ?? null,
        }
      }
      await new Promise((r) => setTimeout(r, 3000))
    }
    throw new Error('WO bengkel belum terbit')
  },
})

export const bengkelOrder = api({
  ringkasan:
    'Klien membuat Order dari tiket dan memilih bengkel terhubung lewat API (setara dialog Buat Order); kiriman ke bengkel terbit otomatis. Untuk membawa data ke awal langkah (`capai`).',
  hasil: '{ id, nomor }',
  dokumen: (h) => [{ tabel: 'orders', where: { id: (h as { id: string }).id } }],
  argumen: z
    .object({
      sebagai: persona.default('mbl.planner'),
      tiket: id.describe('id tiket yang sudah disetujui'),
      bengkel: z.string().default('Demo Fleet Co.'),
    })
    .strict(),
  urai: () => 'Klien membuat Order untuk bengkel terhubung (di belakang layar)',
  async jalankan(ctx, a) {
    const v = await cariBengkel(ctx, a.bengkel)
    const rc = await ctx.as(a.sebagai)
    const r = ctx.ok(
      await ctx.api.send(rc, 'POST', `/work-orders/complaints/${a.tiket}/create-order`, {
        vendor_company_id: v.company_id,
      }),
      'buat Order',
    )
    const o = ctx.ok(await ctx.api.get(rc, `/work-orders/order-list/${r.order_id}`), 'Order')
    return { id: r.order_id, nomor: o.order_number }
  },
})

export const bengkelKeputusan = api({
  ringkasan:
    'Klien memutuskan penawaran bengkel di Order klien lewat API: `terima`, atau `tolak` dengan catatan wajib (setara tombol Terima / Tolak).',
  hasil: '{ id, status }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      order: id.describe('id Order klien'),
      keputusan: z.enum(['terima', 'tolak']),
      catatan: z.string().optional(),
    })
    .strict(),
  urai: (a) =>
    a.keputusan === 'terima'
      ? 'Klien menerima penawaran bengkel'
      : 'Klien menolak penawaran bengkel',
  async jalankan(ctx, a) {
    const p = await proyeksi(ctx, a.sebagai, a.order)
    if (!p) throw new Error('Penawaran bengkel belum sampai di Order klien')
    const rc = await ctx.as(a.sebagai)
    const res =
      a.keputusan === 'terima'
        ? ctx.ok(await ctx.api.send(rc, 'POST', `/work-orders/offers/${p.id}/accept`, {}), 'terima')
        : ctx.ok(
            await ctx.api.send(rc, 'POST', `/work-orders/offers/${p.id}/request-revision`, {
              note: a.catatan ?? 'Harga perlu ditinjau ulang',
            }),
            'tolak',
          )
    return { id: res.id, status: res.status }
  },
})

export const bengkelKerja = api({
  ringkasan:
    'Bengkel mengerjakan WO lewat API (setara layar WO): buka sesi untuk mekanik, mulai, dokumentasikan semua item (catatan + satu foto), dan bila `akhiri` akhiri sesi dengan catatan serah terima.',
  hasil: '{ status }',
  argumen: z
    .object({
      sebagai: persona.default('demo.client'),
      mekanik: persona.default('demo.mechanic'),
      wo: id,
      akhiri: z.boolean().default(false),
    })
    .strict(),
  urai: (a) => (a.akhiri ? 'Bengkel mengerjakan dan mengakhiri sesi' : 'Bengkel mengerjakan WO'),
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const base = `/work-orders/orders/${a.wo}`
    const mekanikId = await ctx.lib.personaUserId(a.mekanik)
    ctx.ok(
      await ctx.api.send(rc, 'POST', `${base}/shifts/start`, {
        shift_name: 'Sesi 1',
        mechanic_ids: [mekanikId],
      }),
      'buka sesi',
    )
    ctx.ok(await ctx.api.send(rc, 'POST', `${base}/shifts/start-work`, {}), 'mulai sesi')
    const wo = ctx.ok(await ctx.api.get(rc, base), 'WO')
    for (const d of wo.details ?? []) {
      ctx.ok(
        await ctx.api.send(rc, 'POST', `${base}/parts/${d.id}/complete`, {
          note: 'Kampas rem depan diganti, rem diuji di tempat',
          photo_urls: [ctx.kit.photoUrl('foto1')],
          completed_quantity: Number(d.quantity ?? 1),
          tracking_selections: [],
          executor_ids: [mekanikId],
        }),
        'dokumentasi item',
      )
    }
    if (a.akhiri)
      ctx.ok(
        await ctx.api.send(rc, 'POST', `${base}/shifts/end`, {
          handover_note: 'Kampas terpasang, rem normal',
        }),
        'akhiri sesi',
      )
    const akhir = ctx.ok(await ctx.api.get(rc, base), 'WO')
    return { status: akhir.status }
  },
})

export const bengkelVerifikasi = api({
  ringkasan:
    'Klien memverifikasi hasil pekerjaan bengkel di penawaran proyeksi lewat API, atau menolaknya dengan catatan wajib (`tolak`).',
  hasil: '{ status }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      order: id.describe('id Order klien'),
      tolak: z.string().optional().describe('catatan penolakan; kosong = verifikasi'),
    })
    .strict(),
  urai: (a) => (a.tolak ? 'Klien menolak hasil pekerjaan' : 'Klien memverifikasi hasil pekerjaan'),
  async jalankan(ctx, a) {
    const p = await proyeksi(ctx, a.sebagai, a.order)
    if (!p) throw new Error('Penawaran bengkel belum sampai di Order klien')
    const rc = await ctx.as(a.sebagai)
    const r = ctx.ok(
      await ctx.api.send(
        rc,
        'POST',
        `/work-orders/offers/${p.id}/${a.tolak ? 'reject-work' : 'verify-work'}`,
        a.tolak ? { note: a.tolak } : {},
      ),
      a.tolak ? 'tolak hasil' : 'verifikasi hasil',
    )
    return { status: r.status }
  },
})

export const bengkelBatal = api({
  ringkasan:
    'Klien membatalkan Order eksternal lewat API (aturan server FMS-253). Dengan `harusDitolak` aksi justru wajib ditolak server dan pesan galatnya dikembalikan; tanpa itu pembatalan wajib berhasil.',
  hasil: '{ status, pesan }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      order: id.describe('id Order klien'),
      alasan: z.string().min(3).default('Dibatalkan oleh skenario'),
      harusDitolak: z.boolean().default(false),
      pesanHarusMemuat: z.string().optional().describe('potongan pesan galat yang diharapkan'),
      tarikPenawaran: z
        .boolean()
        .default(false)
        .describe('batalkan dulu penawaran klien sendiri yang masih berjalan (mis. Order PB)'),
    })
    .strict(),
  urai: (a) =>
    a.harusDitolak ? 'Coba batalkan Order lewat API (harus ditolak)' : 'Batalkan Order lewat API',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    if (a.tarikPenawaran) {
      const list = ctx.lib.rows(
        ctx.ok(await ctx.api.get(rc, `/work-orders/orders/${a.order}/offers`), 'penawaran Order'),
      )
      for (const o of list.filter((x) => ['DRAFT', 'SUBMITTED'].includes(String(x.status))))
        ctx.ok(
          await ctx.api.send(rc, 'POST', `/work-orders/offers/${o.id}/cancel`, {}),
          'tarik penawaran',
        )
    }
    const res = await ctx.api.send(rc, 'POST', `/work-orders/order-list/${a.order}/cancel`, {
      reason: a.alasan,
    })
    const pesan = String(res.body?.error?.message ?? '')
    if (a.harusDitolak) {
      if (res.status < 400) throw new Error('Pembatalan seharusnya ditolak tetapi berhasil')
      if (a.pesanHarusMemuat && !pesan.includes(a.pesanHarusMemuat))
        throw new Error(`Pesan penolakan tidak memuat "${a.pesanHarusMemuat}": ${pesan}`)
      ctx.log(`Ditolak server: ${pesan}`)
      return { status: 'DITOLAK', pesan }
    }
    ctx.ok(res, 'batalkan Order')
    return { status: res.body?.status ?? 'CANCELLED', pesan: '' }
  },
})

export const bengkelTitikPb = api({
  ringkasan:
    'Cari satu titik jadwal Perawatan Berkala milik klien yang belum punya Order (prioritas Terlambat) dan kembalikan kunci rutenya, supaya halaman Buat Order Perawatan Berkala bisa dibuka langsung.',
  hasil: '{ due_key, unit, paket, status }',
  argumen: z.object({ sebagai: persona.default('mbl.planner') }).strict(),
  urai: () => 'Cari titik jadwal PB yang belum punya Order (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const rows = ctx.lib
      .rows(ctx.ok(await ctx.api.get(rc, '/maintenance/due'), 'jadwal'))
      .filter((r) => r.due_key && !r.active_order_number)
    const urut = ['OVERDUE', 'PAST_DUE', 'DUE_SOON', 'UPCOMING_ACTIVE']
    const pilih = urut.map((s) => rows.find((r) => r.status === s)).find(Boolean)
    if (!pilih) throw new Error('Tak ada titik jadwal PB yang bebas Order')
    ctx.log(`Titik ${pilih.plate} · ${pilih.rule_name} (${pilih.status})`)
    return {
      due_key: pilih.due_key,
      unit: pilih.plate,
      paket: pilih.rule_name,
      status: pilih.status,
    }
  },
})
