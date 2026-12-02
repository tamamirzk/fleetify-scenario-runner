// Aksi pustaka SPK Manual Perawatan Berkala (FMS-266/262): Order dari jadwal di bengkel internal,
// bacaan MR, serah gudang, dan `spk-manual-maju` untuk membawa data ke awal langkah mana pun.
import { z } from 'zod'
import { PERSONA_IDS } from '../core/personas.ts'
import type { ApiTarget, BaseCtx, Body } from '../core/types.ts'
import { api } from './types.ts'

const persona = z.enum(PERSONA_IDS)
const id = z.string().min(1)
const FOTO = (ctx: BaseCtx) => ({ name: 'bukti.png', url: ctx.kit.photoUrl('spk-manual') })

/** Order dengan penawaran PB-10K: tiap baris paket mula-mula bersumber stok perusahaan. */
export const spkManualOrder = api({
  ringkasan:
    'Buat Order SPK Manual Perawatan Berkala dari jadwal (paket PB-10K) di bengkel internal, dengan baris paket apa adanya; mencari unit dan posisi jadwal yang masih kosong lewat API.',
  hasil: '{ order_id, offer_id, offer_nomor, order_nomor, unit, unit_id, gudang_id, posisi }',
  dokumen: (h) => [{ tabel: 'orders', where: { id: (h as { order_id: string }).order_id } }],
  argumen: z
    .object({
      sebagai: persona.default('mbl.planner'),
      program: z.string().default('PB HD465 Dump Truck'),
      paket: z.string().default('PB-10K'),
      bengkel: z.string().default('Workshop Site Alpha'),
      gudang: z.string().default('WH-ALPHA'),
      oli: z
        .object({ id, nama: z.string() })
        .passthrough()
        .optional()
        .describe(
          'barang oli segar (aksi `spk-manual-oli`) yang menggantikan Oli Mesin katalog, jumlah tetap',
        ),
    })
    .strict(),
  urai: () => 'Buat Order SPK Manual PB dari jadwal (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const programs = ctx.lib.rows(
      ctx.ok(await ctx.api.get(rc, '/maintenance/programs?per_page=50'), 'daftar program PB'),
    )
    const program = programs.find((p) => p.name === a.program)
    if (!program) throw new Error(`Program ${a.program} tidak ditemukan`)
    const step = (program.steps as Body[]).find((s) => s.name === a.paket)
    if (!step) throw new Error(`Paket ${a.paket} tidak ada di program ${a.program}`)
    const ws = await ctx.kit.findWorkshop(rc, a.bengkel)
    const wh = await ctx.kit.findWarehouse(rc, a.gudang)
    const assignments = ctx.ok(
      await ctx.api.get(rc, `/maintenance/programs/${program.id}/assignments`),
      'unit program',
    ) as Body[]
    // Unit tanpa Order aktif didahulukan.
    const units = [...assignments].sort(
      (x, y) => (x.active_orders?.length ?? 0) - (y.active_orders?.length ?? 0),
    )
    const lines = (step.lines as Body[]).map((l) =>
      l.item_kind === 'PART'
        ? {
            item_kind: 'PART',
            part_id: a.oli && /Oli Mesin/i.test(String(l.part_name)) ? a.oli.id : l.part_id,
            item_name: a.oli && /Oli Mesin/i.test(String(l.part_name)) ? a.oli.nama : l.part_name,
            quantity: l.quantity,
            unit_price_rupiah: '0',
            material_source: 'COMPANY_STOCK',
          }
        : {
            item_kind: 'JASA',
            jasa_id: l.jasa_id,
            item_name: l.part_name,
            quantity: l.quantity,
            unit_price_rupiah: '0',
          },
    )
    // Titik 10K tapi bukan 20K: posisi ≡ 2 (mod 4) pada kelipatan dasar 5.000 km.
    let galat = ''
    for (const u of units.slice(0, 4)) {
      for (let pos = 14; pos < 14 + 4 * 60; pos += 4) {
        const res = await ctx.api.send(rc, 'POST', '/work-orders/orders/from-schedule', {
          vehicle_id: u.vehicle_id,
          workshop_location_id: ws.id,
          maintenance_rule_id: step.id,
          schedule_due_key: `${program.id}:${u.vehicle_id}:${pos}`,
          execution_recording: 'MANUAL',
          order_note: 'Uji skenario SPK Manual PB',
          warehouse_id: wh.id,
          lines,
        })
        if (res.status < 300) {
          const order = ctx.ok(
            await ctx.api.get(rc, `/work-orders/order-list/${res.body.order_id}`),
            'baca Order',
          )
          const v = ctx.ok(await ctx.api.get(rc, `/fleet/vehicles/${u.vehicle_id}`), 'baca unit')
          ctx.log(`Order ${order.order_number} (unit ${v.license_number}, posisi ${pos})`)
          return {
            order_id: res.body.order_id,
            offer_id: res.body.offer_id,
            offer_nomor: res.body.offer_number,
            order_nomor: order.order_number,
            unit: v.lambung_id ?? v.license_number,
            unit_id: u.vehicle_id,
            gudang_id: wh.id,
            posisi: pos,
          }
        }
        galat = JSON.stringify(res.body).slice(0, 200)
        // Hanya posisi yang terpakai/tak cocok paket yang dilewati; galat lain berhenti.
        if (res.status !== 409 && !/Paket|sudah|ada/i.test(galat)) break
      }
    }
    throw new Error(`Order SPK Manual tidak terbuat. Galat terakhir: ${galat}`)
  },
})

/** Baca MR milik Order dan periksa isinya. */
export const spkManualMr = api({
  ringkasan:
    'Baca Material Request milik Order SPK Manual dan periksa isinya: baris yang harus ada dan yang tidak boleh ada (nama barang).',
  hasil: '{ id, nomor, status, baris: string[] }',
  dokumen: (h) => [{ tabel: 'material_requests', where: { id: (h as { id: string }).id } }],
  argumen: z
    .object({
      sebagai: persona.default('mbl.storekeeper'),
      order: id,
      harusAda: z.array(z.string()).default([]),
      tidakBoleh: z.array(z.string()).default([]),
    })
    .strict(),
  urai: () => 'Periksa isi MR Order (di belakang layar)',
  async jalankan(ctx, a) {
    const mr = await bacaMr(ctx, a.sebagai, a.order)
    const baris = mr.lines.map((l: Body) => String(l.description))
    for (const n of a.harusAda)
      if (!baris.some((b: string) => b.includes(n)))
        throw new Error(`MR tidak memuat ${n}: ${baris.join(', ')}`)
    for (const n of a.tidakBoleh)
      if (baris.some((b: string) => b.includes(n)))
        throw new Error(`MR memuat ${n} yang tak boleh ada`)
    return { id: mr.id, nomor: mr.mr_number, status: mr.status, baris }
  },
})

async function bacaMr(ctx: BaseCtx, who: z.infer<typeof persona>, order: string): Promise<Body> {
  const rc = await ctx.as(who)
  const list = ctx.lib.rows(
    ctx.ok(await ctx.api.get(rc, '/inventory/material-requests'), 'daftar MR'),
  )
  const row = list.find((r) => r.order_id === order)
  if (!row) throw new Error('MR Order belum terbit')
  return ctx.ok(await ctx.api.get(rc, `/inventory/material-requests/${row.id}`), 'baca MR')
}

async function serah(
  ctx: BaseCtx,
  who: z.infer<typeof persona>,
  order: string,
  gudang: string,
  penerima: z.infer<typeof persona>,
) {
  const rc = await ctx.as(who)
  const mr = await bacaMr(ctx, who, order)
  if (mr.status === 'ISSUED') return mr
  const tracking: Body[] = []
  for (const l of mr.lines as Body[]) {
    if (!l.part_id) continue
    const ent = ctx.lib
      .rows(
        ctx.ok(
          await ctx.api.get(rc, `/inventory/items/${l.part_id}/tracking?warehouse_id=${gudang}`),
          'stok pelacakan',
        ),
      )
      .filter((e) => e.status === 'AVAILABLE' && Number(e.quantity) > 0)
    if (!ent.length) continue
    let need = Number(l.quantity)
    const entries: Body[] = []
    for (const e of ent) {
      if (need <= 0) break
      const take = Math.min(Number(e.quantity), need)
      entries.push({ code: e.code, quantity: take })
      need -= take
    }
    tracking.push({ line_id: l.id, entries })
  }
  ctx.ok(
    await ctx.api.send(rc, 'POST', `/inventory/material-requests/${mr.id}/issue`, {
      warehouse_id: gudang,
      note: 'Uji skenario: serah penuh part gudang',
      receiver: { id: await ctx.lib.personaUserId(penerima), kind: 'USER' },
      attachments: [FOTO(ctx)],
      tracking_selections: tracking.length ? tracking : undefined,
    }),
    'serah MR',
  )
  return mr
}

export const spkManualSerah = api({
  ringkasan:
    'Petugas gudang menyerahkan seluruh baris MR Order SPK Manual penuh ke penerima (lewat API).',
  hasil: '{ id, nomor }',
  dokumen: (h) => [{ tabel: 'material_requests', where: { id: (h as { id: string }).id } }],
  argumen: z
    .object({
      sebagai: persona.default('mbl.storekeeper'),
      order: id,
      gudang: id.describe('id gudang'),
      penerima: persona.default('mbl.planner'),
    })
    .strict(),
  urai: () => 'Serahkan MR Order penuh (di belakang layar)',
  async jalankan(ctx, a) {
    const mr = await serah(ctx, a.sebagai, a.order, a.gudang, a.penerima)
    return { id: mr.id, nomor: mr.mr_number }
  },
})

const TINGKAT = [
  'campuran',
  'diajukan',
  'disetujui',
  'diserah',
  'dokumentasi-draf',
  'dokumentasi',
] as const

/** Baris penawaran dari satu paket PB (part dari stok perusahaan, harga 0 mengikuti HPP). */
async function barisPaket(
  ctx: BaseCtx,
  rc: ApiTarget,
  programName: string,
  paket: string,
  oli?: { id: string; nama: string },
): Promise<Body[]> {
  const programs = ctx.lib.rows(
    ctx.ok(await ctx.api.get(rc, '/maintenance/programs?per_page=50'), 'daftar program PB'),
  )
  const program = programs.find((p) => p.name === programName)
  if (!program) throw new Error(`Program ${programName} tidak ditemukan`)
  const step = (program.steps as Body[]).find((x) => x.name === paket)
  if (!step) throw new Error(`Paket ${paket} tidak ada di program ${programName}`)
  return (step.lines as Body[]).map((l) =>
    l.item_kind === 'PART'
      ? {
          item_kind: 'PART',
          // Barang oli segar (bila diberikan) menggantikan Oli Mesin katalog, yang stoknya habis dipakai jalan lain.
          ...(oli && /Oli Mesin/i.test(String(l.part_name))
            ? { part_id: oli.id, item_name: oli.nama, quantity: 5 }
            : { part_id: l.part_id, item_name: l.part_name, quantity: l.quantity }),
          unit_price_rupiah: '0',
          material_source: 'COMPANY_STOCK',
        }
      : {
          item_kind: 'JASA',
          jasa_id: l.jasa_id,
          item_name: l.part_name,
          quantity: l.quantity,
          unit_price_rupiah: '0',
        },
  )
}

async function campuran(
  ctx: BaseCtx,
  who: z.infer<typeof persona>,
  offerId: string,
  gudang: string,
  oli?: { id: string; nama: string },
) {
  const rc = await ctx.as(who)
  let offer = ctx.ok(await ctx.api.get(rc, `/work-orders/offers/${offerId}`), 'baca penawaran')
  if (!(offer.lines as Body[] | undefined)?.length) {
    // Order dari tiket: penawarannya lahir kosong, jadi baris paket PB-10K diisi dulu.
    ctx.ok(
      await ctx.api.send(rc, 'PUT', `/work-orders/offers/${offerId}/lines`, {
        tax_enabled: false,
        warehouse_id: gudang,
        lines: await barisPaket(ctx, rc, 'PB HD465 Dump Truck', 'PB-10K', oli),
      }),
      'isi baris paket',
    )
    offer = ctx.ok(await ctx.api.get(rc, `/work-orders/offers/${offerId}`), 'baca penawaran')
  }
  const lines = (offer.lines as Body[]).map((l) => {
    const lokal = l.item_kind === 'PART' && /Fuel Filter/i.test(String(l.item_name))
    return {
      item_kind: l.item_kind,
      part_id: l.part_id ?? undefined,
      jasa_id: l.jasa_id ?? undefined,
      item_name: l.item_name,
      quantity: l.quantity,
      unit_price_rupiah: lokal ? '425000' : (l.unit_price_rupiah ?? '0'),
      material_source:
        l.item_kind === 'PART' ? (lokal ? 'VENDOR_SUPPLIED' : 'COMPANY_STOCK') : undefined,
    }
  })
  ctx.ok(
    await ctx.api.send(rc, 'PUT', `/work-orders/offers/${offerId}/lines`, {
      tax_enabled: false,
      warehouse_id: gudang,
      lines,
    }),
    'simpan baris campuran',
  )
}

export async function dokumentasi(
  ctx: BaseCtx,
  who: z.infer<typeof persona>,
  orderId: string,
  unitId: string,
  tanpaBaris?: string,
) {
  const rc = await ctx.as(who)
  const cur = ctx.ok(
    await ctx.api.get(rc, `/work-orders/orders/${orderId}/manual-record`),
    'baca dokumentasi',
  )
  const v = ctx.ok(await ctx.api.get(rc, `/fleet/vehicles/${unitId}`), 'baca unit')
  ctx.ok(
    await ctx.api.send(rc, 'PUT', `/work-orders/orders/${orderId}/manual-record`, {
      // Kemarin: layar mengirim ulang tanggalnya tanpa jam, dan hari ini bisa terbaca masa depan.
      performed_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
      odometer_at: Math.ceil(Number(v.current_odometer ?? 0)),
      reference_number: 'NOTA-SPK-MANUAL',
      executor_name: 'Bengkel internal',
      note: 'Fuel Filter dibeli lokal, Oli dari gudang',
      lines: (cur.lines as Body[])
        .filter((l) => !tanpaBaris || !String(l.name).includes(tanpaBaris))
        .map((l) => ({ line_id: l.line_id, note: 'sesuai', photos: [FOTO(ctx)] })),
      attachments: [{ name: 'nota-beli-lokal.png', url: ctx.kit.photoUrl('nota-beli-lokal') }],
    }),
    'simpan dokumentasi',
  )
}

export const spkManualMaju = api({
  ringkasan:
    'Bawa Order SPK Manual ke tingkat tertentu lewat API (untuk `capai`): campuran → diajukan → disetujui → diserah → dokumentasi (diisi dan diajukan). Tingkat yang sudah lewat dilewati.',
  argumen: z
    .object({
      order: z
        .object({
          order_id: id,
          offer_id: id,
          unit_id: id,
          gudang_id: id,
          oli: z.object({ id, nama: z.string() }).passthrough().optional(),
        })
        .passthrough(),
      sampai: z.enum(TINGKAT),
    })
    .strict(),
  urai: (a) => `Bawa Order ke tingkat ${a.sampai} (di belakang layar)`,
  async jalankan(ctx, a) {
    const o = a.order
    const sampai = TINGKAT.indexOf(a.sampai)
    const planner = await ctx.as('mbl.planner')
    const cek = async () =>
      ctx.ok(await ctx.api.get(planner, `/work-orders/offers/${o.offer_id}`), 'baca penawaran')
    if ((await cek()).status === 'DRAFT')
      await campuran(ctx, 'mbl.planner', o.offer_id, o.gudang_id, o.oli)
    if (sampai >= 1 && (await cek()).status === 'DRAFT')
      ctx.ok(
        await ctx.api.send(planner, 'POST', `/work-orders/offers/${o.offer_id}/submit`, {}),
        'ajukan penawaran',
      )
    if (sampai >= 2) {
      for (let i = 0; i < 6; i++) {
        const st = (await cek()).status
        if (st === 'APPROVED') break
        const res = await ctx.api.get(
          planner,
          `/approval/requests/for-document?document_type=WORK_ORDER_OFFER&document_id=${o.offer_id}`,
        )
        const req = res.body?.data
        if (req?.status !== 'PENDING') break
        let ok = false
        for (const who of [
          'mbl.superintendent',
          'mbl.plant-superintendent',
          'mbl.supervisor',
          'mbl.foreman',
        ] as const) {
          const r = await ctx.api.send(
            await ctx.as(who),
            'POST',
            `/approval/requests/${req.id}/act`,
            { decision: 'APPROVE', note: 'Uji skenario' },
          )
          if (r.status < 300) {
            ok = true
            break
          }
        }
        if (!ok) throw new Error('Tak ada persona yang berhak menyetujui penawaran')
      }
    }
    if (sampai >= 3) await serah(ctx, 'mbl.storekeeper', o.order_id, o.gudang_id, 'mbl.planner')
    if (sampai >= 4)
      await dokumentasi(
        ctx,
        'mbl.planner',
        o.order_id,
        o.unit_id,
        sampai === 4 ? 'Fuel Filter' : undefined,
      )
    if (sampai >= 5) {
      ctx.ok(
        await ctx.api.send(
          planner,
          'POST',
          `/work-orders/orders/${o.order_id}/manual-record/submit`,
          {},
        ),
        'ajukan dokumentasi',
      )
    }
  },
})

/** Tiket Insidentil yang sudah disetujui (siap dijadikan Order SPK Manual). */
export const spkManualTiket = api({
  ringkasan:
    'Laporkan tiket kerusakan untuk satu unit lalu setujui lewat approval tiket (di belakang layar), siap dijadikan Order SPK Manual.',
  hasil: '{ tiket_id, tiket_nomor, unit, unit_id, gudang_id, bengkel }',
  dokumen: (h) => [
    { tabel: 'vehicle_complaints', where: { id: (h as { tiket_id: string }).tiket_id } },
  ],
  argumen: z
    .object({
      sebagai: persona.default('mbl.mcr'),
      penyetuju: persona.default('mbl.dispatcher'),
      unit: z
        .string()
        .optional()
        .describe(
          'nomor lambung; bila kosong dipilih unit program PB tanpa Order aktif yang berstatus Aktif',
        ),
      rusak: z.boolean().default(true).describe('nyatakan unit Rusak (Breakdown) sebelum tiket'),
      bengkel: z.string().default('Workshop Site Alpha'),
      gudang: z.string().default('WH-ALPHA'),
      judul: z.string().min(3),
      deskripsi: z.string().min(3).default('Disiapkan Scenario Runner untuk skenario SPK Manual.'),
    })
    .strict(),
  urai: () => 'Laporkan dan setujui tiket (di belakang layar)',
  async jalankan(ctx, a) {
    const pel = await ctx.as(a.sebagai)
    const wh = await ctx.kit.findWarehouse(await ctx.as('mbl.storekeeper'), a.gudang)
    const veh = a.unit
      ? await ctx.kit.findVehicle(pel, a.unit)
      : await unitBebas(ctx, await ctx.as('mbl.planner'))
    const sup = await ctx.as('mbl.superintendent')
    if (a.rusak && veh.status === 'ACTIVE')
      ctx.ok(
        await ctx.api.send(sup, 'PATCH', `/fleet/vehicles/${veh.id}/status`, {
          status: 'BREAKDOWN',
          reason_code: 'OTHER',
          reason_note: 'Uji skenario SPK Manual: unit rusak karena tiket',
        }),
        'nyatakan unit rusak',
      )
    const t = ctx.ok(
      await ctx.api.send(pel, 'POST', '/work-orders/complaints', {
        vehicle_id: veh.id,
        location_id: veh.location_id ?? veh.location?.id ?? null,
        title: a.judul,
        description: a.deskripsi,
        attributes: { location: a.bengkel },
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
    const unit = veh.lambung_id ?? veh.license_number
    ctx.log(`Tiket ${t.complaint_number} untuk unit ${unit}`)
    return {
      tiket_id: t.id,
      tiket_nomor: t.complaint_number,
      unit,
      unit_id: veh.id,
      gudang_id: wh.id,
      bengkel: a.bengkel,
    }
  },
})

/** Order SPK Manual dari tiket (dibuat lewat API, atau Order yang sudah dibuat di layar) beserta draf penawarannya. */
export const spkManualOrderTiket = api({
  ringkasan:
    'Siapkan Order SPK Manual dari tiket: Order dibuat lewat API (atau Order yang sudah ada diberikan lewat `order`), lalu draf penawaran kosong diterbitkan bila belum ada.',
  hasil: '{ order_id, offer_id, offer_nomor, order_nomor, unit, unit_id, gudang_id, tiket_id }',
  dokumen: (h) => [{ tabel: 'orders', where: { id: (h as { order_id: string }).order_id } }],
  argumen: z
    .object({
      sebagai: persona.default('mbl.planner'),
      tiket: z
        .object({ tiket_id: id, unit: z.string(), unit_id: id, gudang_id: id, bengkel: z.string() })
        .passthrough(),
      order: z.string().optional().describe('id Order yang sudah dibuat di layar'),
      backlog: z
        .string()
        .optional()
        .describe(
          'id item backlog PCM (aksi `spk-manual-backlog`): Order dibuat dari backlog oleh superintendent (Planner tak punya akses backlog)',
        ),
      oli: z
        .object({ id, nama: z.string() })
        .passthrough()
        .optional()
        .describe(
          'barang oli segar (aksi `barang`) untuk baris gudang penawaran; hasilnya ikut dibawa',
        ),
      penawaran: z
        .boolean()
        .default(true)
        .describe('terbitkan draf penawaran kosong bila belum ada; false = hanya Order'),
    })
    .strict(),
  urai: () => 'Siapkan Order SPK Manual dan draf penawaran (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    let orderId = a.order
    if (!orderId) {
      const ws = await ctx.kit.findWorkshop(rc, a.tiket.bengkel)
      const o = a.backlog
        ? ctx.ok(
            await ctx.api.send(
              await ctx.as('mbl.superintendent'),
              'POST',
              '/work-orders/orders/from-pcm-backlog',
              {
                follow_up_ids: [a.backlog],
                workshop_location_id: ws.id,
                service_mode: 'WORKSHOP',
                execution_recording: 'MANUAL',
              },
            ),
            'buat Order PCM manual',
          )
        : ctx.ok(
            await ctx.api.send(
              rc,
              'POST',
              `/work-orders/complaints/${a.tiket.tiket_id}/create-order`,
              { workshop_location_id: ws.id, execution_recording: 'MANUAL' },
            ),
            'buat Order manual',
          )
      orderId = (o.order_id ?? o.id) as string
    }
    const order = ctx.ok(await ctx.api.get(rc, `/work-orders/order-list/${orderId}`), 'baca Order')
    const hasil = {
      order_id: orderId,
      offer_id: '',
      offer_nomor: '',
      order_nomor: order.order_number,
      unit: a.tiket.unit,
      unit_id: a.tiket.unit_id,
      gudang_id: a.tiket.gudang_id,
      tiket_id: a.tiket.tiket_id,
      oli: a.oli ? { id: a.oli.id, nama: a.oli.nama } : undefined,
    }
    const list = ctx.lib.rows(
      ctx.ok(await ctx.api.get(rc, `/work-orders/orders/${orderId}/offers`), 'daftar penawaran'),
    )
    let offer = list.find((x) => x.status !== 'CANCELLED')
    if (!offer && !a.penawaran) return hasil
    if (!offer)
      offer = ctx.ok(
        await ctx.api.send(rc, 'POST', `/work-orders/orders/${orderId}/issue-offer`, {
          lines: [],
          seed_from_rpl: false,
        }),
        'terbitkan penawaran',
      )
    ctx.log(`Order ${order.order_number}, penawaran ${offer.offer_number}`)
    return { ...hasil, offer_id: offer.id, offer_nomor: offer.offer_number }
  },
})

const WO_SELESAI = [
  'COMPLETED',
  'VERIFIED',
  'INVOICED',
  'CANCELLED',
  'CANCELLED_PENDING_RETURN',
  'REJECTED',
]

/** Unit program PB yang Aktif, tanpa Order aktif, dan tanpa Work Order aktif. */
async function unitBebas(ctx: BaseCtx, rc: ApiTarget): Promise<Body> {
  const programs = ctx.lib.rows(
    ctx.ok(await ctx.api.get(rc, '/maintenance/programs?per_page=50'), 'daftar program PB'),
  )
  const program = programs.find((p) => p.name === 'PB HD465 Dump Truck')
  if (!program) throw new Error('Program PB HD465 Dump Truck tidak ditemukan')
  const assignments = ctx.ok(
    await ctx.api.get(rc, `/maintenance/programs/${program.id}/assignments`),
    'unit program',
  ) as Body[]
  for (const u of assignments) {
    if (u.active_orders?.length) continue
    const v = ctx.ok(await ctx.api.get(rc, `/fleet/vehicles/${u.vehicle_id}`), 'baca unit')
    if (v.status !== 'ACTIVE') continue
    // Work Order aktif milik unit menahan pelepasan status, jadi unit itu dilewati.
    const wos = ctx.lib.rows(
      ctx.ok(
        await ctx.api.get(
          rc,
          `/work-orders/orders?search=${encodeURIComponent(v.license_number ?? v.lambung_id)}&per_page=50`,
        ),
        'WO unit',
      ),
    )
    const aktif = wos.filter(
      (w) =>
        w.vehicle_id === v.id &&
        !WO_SELESAI.includes(String(w.status)) &&
        w.order_type !== 'INSPECTION',
    )
    if (!aktif.length) return v
  }
  throw new Error('Tak ada unit program PB yang Aktif tanpa Order aktif')
}

export const spkManualUnit = api({
  ringkasan:
    'Baca status unit lewat API dan gagal bila tidak sama dengan yang diharapkan (mis. Aktif setelah dokumentasi SPK Manual disetujui).',
  hasil: '{ status, unit }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.planner'),
      unit_id: id,
      harus: z.enum(['ACTIVE', 'BREAKDOWN', 'MAINTENANCE']).optional(),
    })
    .strict(),
  urai: (a) => `Periksa status unit${a.harus ? ` ${a.harus}` : ''} (di belakang layar)`,
  async jalankan(ctx, a) {
    const v = ctx.ok(
      await ctx.api.get(await ctx.as(a.sebagai), `/fleet/vehicles/${a.unit_id}`),
      'baca unit',
    )
    if (a.harus && v.status !== a.harus)
      throw new Error(`Status unit ${v.status}, seharusnya ${a.harus}`)
    return { status: v.status, unit: v.lambung_id ?? v.license_number }
  },
})

export const spkManualTiketStatus = api({
  ringkasan:
    'Baca status tiket lewat API dan gagal bila tidak sama dengan yang diharapkan (mis. RESOLVED setelah dokumentasi disetujui).',
  hasil: '{ status, nomor }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.planner'),
      tiket_id: id,
      harus: z.string().optional(),
    })
    .strict(),
  urai: () => 'Periksa status tiket (di belakang layar)',
  async jalankan(ctx, a) {
    const t = ctx.ok(
      await ctx.api.get(await ctx.as(a.sebagai), `/work-orders/complaints/${a.tiket_id}`),
      'baca tiket',
    )
    if (a.harus && t.status !== a.harus)
      throw new Error(`Status tiket ${t.status}, seharusnya ${a.harus}`)
    return { status: t.status, nomor: t.complaint_number }
  },
})

/** Saklar pencatatan biaya kendaraan tenant (setelan tingkat platform). */
export const spkManualBiayaSaklar = api({
  ringkasan:
    'Nyalakan atau matikan pencatatan biaya kendaraan tenant lewat admin platform, dan kembalikan keadaan semula yang dilaporkan di hasil (untuk `bersihkan`).',
  hasil: '{ sebelumnya: boolean, sekarang: boolean }',
  argumen: z.object({ aktif: z.boolean() }).strict(),
  urai: (a) =>
    `${a.aktif ? 'Nyalakan' : 'Matikan'} pencatatan biaya kendaraan tenant (di belakang layar)`,
  async jalankan(ctx, a) {
    const rc = await ctx.lib.apiOwner()
    try {
      const id = await ctx.lib.tenantCompanyId(rc)
      const cur = ctx.ok(await ctx.api.get(rc, `/platform/companies/${id}`), 'baca tenant')
      const sebelumnya = Boolean(cur.vehicle_cost_capture_enabled)
      if (sebelumnya !== a.aktif)
        ctx.ok(
          await ctx.api.send(
            rc,
            'POST',
            `/platform/companies/${id}/vehicle-cost-capture/${a.aktif ? 'enable' : 'disable'}`,
          ),
          'ubah saklar biaya',
        )
      ctx.log(
        `Pencatatan biaya kendaraan: ${sebelumnya ? 'aktif' : 'mati'} -> ${a.aktif ? 'aktif' : 'mati'}`,
      )
      return { sebelumnya, sekarang: a.aktif }
    } finally {
      await rc.dispose()
    }
  },
})

export const spkManualBiaya = api({
  ringkasan:
    'Baca biaya aktual kendaraan lewat API dan gagal bila tak ada entri Sparepart dari pergerakan stok (Material Request Order manual) yang catatannya memuat teks `barang` dengan nilai tepat `sparepart`.',
  hasil: '{ amount_rupiah, catatan }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      unit_id: id,
      barang: z.string().min(2).describe('nama barang yang tercantum di catatan entri biaya'),
      sparepart: z.number().describe('nilai entri (rupiah) yang harus tercatat, tepat'),
    })
    .strict(),
  urai: () => 'Periksa biaya kendaraan tercatat (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const r = ctx.ok(
      await ctx.api.get(
        rc,
        `/fleet/vehicles/${a.unit_id}/costs?project_id=all&page=1&page_size=50`,
      ),
      'baca biaya kendaraan',
    )
    const entri = ((r.data ?? []) as Body[]).find(
      (e) =>
        e.category === 'SPAREPART' &&
        e.source_type === 'STOCK_MOVEMENT' &&
        e.kind === 'CHARGE' &&
        String(e.note ?? '').includes(a.barang),
    )
    if (!entri) throw new Error(`Tak ada entri biaya Sparepart untuk ${a.barang}`)
    if (Number(entri.amount_rupiah) !== a.sparepart)
      throw new Error(
        `Entri ${a.barang} bernilai ${entri.amount_rupiah}, seharusnya ${a.sparepart}`,
      )
    return { amount_rupiah: entri.amount_rupiah, catatan: entri.note }
  },
})

export const spkManualPagar = api({
  ringkasan:
    'Coba melawan pagar Order SPK Manual lewat API dan gagal bila ada yang lolos: minta pemeriksaan, tugaskan pemeriksaan ENTRY dan QUALITY, serta kirim ke bengkel terhubung bila tenant punya vendor.',
  hasil: '{ ditolak: string[], dilewati: string[] }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      order: id,
      unit_id: id,
      mekanik: persona.default('mbl.mechanic'),
    })
    .strict(),
  urai: () => 'Coba melawan pagar Order manual (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const rp = await ctx.as('mbl.planner')
    const mekanik = await ctx.lib.personaUserId(a.mekanik)
    const ditolak: string[] = []
    const dilewati: string[] = []
    const cek = (label: string, res: { status: number; body: Body }) => {
      if (res.status < 400)
        throw new Error(`${label} lolos (HTTP ${res.status}) padahal harus ditolak`)
      ditolak.push(`${label}: HTTP ${res.status}`)
    }
    cek(
      'minta pemeriksaan',
      await ctx.api.send(rp, 'POST', `/work-orders/order-list/${a.order}/request-inspection`, {
        reason: 'Uji pagar SPK Manual',
      }),
    )
    for (const kind of ['ENTRY', 'QUALITY'])
      cek(
        `tugaskan pemeriksaan ${kind}`,
        await ctx.api.send(rc, 'POST', '/work-orders/inspections', {
          order_id: a.order,
          vehicle_id: a.unit_id,
          assigned_to: mekanik,
          inspection_kind: kind,
        }),
      )
    const opts = ctx.ok(await ctx.api.get(rp, '/work-orders/workshop-options'), 'bengkel')
    const vendor = (opts.vendors ?? [])[0]
    if (vendor)
      cek(
        'kirim ke bengkel terhubung',
        await ctx.api.send(rc, 'POST', `/work-orders/orders/${a.order}/dispatches`, {
          vendor_company_id: vendor.vendor_company_id ?? vendor.id,
        }),
      )
    else dilewati.push('kirim ke bengkel terhubung: tenant uji tak punya vendor')
    for (const n of dilewati) ctx.note(n)
    return { ditolak, dilewati }
  },
})

export const spkManualBatal = api({
  ringkasan:
    'Batalkan Order SPK Manual yang masih terbuka tanpa penawaran (untuk `bersihkan`), supaya unit tidak tertahan; tiket tertaut dibuka kembali. Order yang sudah tidak terbuka dibiarkan.',
  argumen: z.object({ sebagai: persona.default('mbl.superintendent'), order: id }).strict(),
  urai: () => 'Batalkan Order uji (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const o = ctx.ok(await ctx.api.get(rc, `/work-orders/order-list/${a.order}`), 'baca Order')
    if (o.status !== 'OPEN' || !o.can_cancel) {
      ctx.log(`Order ${o.order_number} tidak dibatalkan (status ${o.status})`)
      return
    }
    ctx.ok(
      await ctx.api.send(rc, 'POST', `/work-orders/order-list/${a.order}/cancel`, {
        reason: 'Penutup skenario uji pagar SPK Manual',
      }),
      'batalkan Order',
    )
    ctx.log(`Order ${o.order_number} dibatalkan`)
  },
})

export const spkManualIsiOli = api({
  ringkasan:
    'Pastikan Oli Mesin 15W-40 di gudang punya batch tersedia minimal 40: bila kurang, terima barang langsung (non-PO) satu batch baru 40 liter lewat Penerimaan Barang. Layar yang ditonton tidak berubah.',
  hasil: '{ tersedia, ditambah }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.storekeeper'),
      gudang: z.string().default('WH-ALPHA'),
      barang: z.string().default('Oli Mesin 15W-40'),
      minimal: z.number().default(40),
    })
    .strict(),
  urai: () => 'Pastikan stok Oli Mesin cukup (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const wh = await ctx.kit.findWarehouse(rc, a.gudang)
    const items = ctx.lib.rows(
      ctx.ok(
        await ctx.api.get(rc, `/inventory/items?search=${encodeURIComponent(a.barang)}&limit=20`),
        'cari barang',
      ),
    )
    const item = items.find((x) => x.name === a.barang)
    if (!item) throw new Error(`Barang ${a.barang} tidak ditemukan`)
    const tersedia = async () =>
      ctx.lib
        .rows(
          ctx.ok(
            await ctx.api.get(rc, `/inventory/items/${item.id}/tracking?warehouse_id=${wh.id}`),
            'stok pelacakan',
          ),
        )
        .filter((e) => e.status === 'AVAILABLE')
        .reduce((n, e) => n + Number(e.quantity), 0)
    const ada = await tersedia()
    if (ada >= a.minimal) return { tersedia: ada, ditambah: 0 }
    const sup = ctx.lib.rows(
      ctx.ok(await ctx.api.get(rc, '/master-data/vendors?per_page=20'), 'pemasok'),
    )
    const supplier = sup.find((v) => (v.roles ?? []).includes('SUPPLIER'))
    if (!supplier) throw new Error('Tak ada pemasok untuk penerimaan barang')
    const gr = ctx.ok(
      await ctx.api.send(rc, 'POST', '/inventory/goods-receipts', {
        source_type: 'DIRECT_INBOUND',
        warehouse_id: wh.id,
        supplier_id: supplier.id,
        receiver_name: 'Wati Penjaga Gudang',
        received_at: new Date().toISOString(),
        note: 'Isi ulang oli untuk skenario SPK Manual',
        lines: [
          {
            part_id: item.id,
            quantity: 40,
            unit_cost_rupiah: '55250',
            tracking: [{ code: `LOT-SPK-${ctx.stempel}`, quantity: 40 }],
          },
        ],
      }),
      'buat penerimaan barang',
    )
    ctx.ok(
      await ctx.api.send(rc, 'POST', `/inventory/goods-receipts/${gr.id}/post`, {}),
      'posting penerimaan',
    )
    const baru = await tersedia()
    ctx.log(`Oli Mesin tersedia ${ada} -> ${baru}`)
    return { tersedia: baru, ditambah: 40 }
  },
})

const GERBANG_TIPE = 'MANUAL_SPK_DOCUMENTATION'
const MAPPING_SKENARIO = (nama: unknown) => String(nama ?? '').endsWith('(skenario)')

/** Titik gerbang Dokumentasi SPK Manual di Manajemen Workflow (satu per tenant). */
async function titikGerbang(ctx: BaseCtx, rc: ApiTarget) {
  const pts = ctx.ok(await ctx.api.get(rc, '/workflows/configuration-points'), 'titik konfigurasi')
  const t = (pts.data ?? []).find(
    (x: Body) => x.kind === 'GATE' && x.document === GERBANG_TIPE && x.action === 'submit',
  )
  if (!t) throw new Error(`Titik gerbang ${GERBANG_TIPE} tak ada di Manajemen Workflow tenant`)
  return t as Body
}

const pasangStep = async (ctx: BaseCtx, rc: ApiTarget, t: Body, assignmentId: string | null) => {
  const r = await ctx.api.send(rc, 'PATCH', `/workflows/${t.workflow_id}/steps/${t.step_id}`, {
    approval_assignment_id: assignmentId,
  })
  if (r.status >= 300) throw new Error(`pasang penyetuju gerbang: ${r.status}`)
}

export const spkManualGerbang = api({
  ringkasan:
    'Pasang penyetuju pada gerbang Dokumentasi SPK Manual (FMS-262): buat mapping `MANUAL_SPK_DOCUMENTATION`/`submit` memakai alur "Approval Anggaran (Penawaran)" (penyetuju Bagus, superintendent) lalu tautkan ke langkah gerbang di Manajemen Workflow, lewat API yang sama dengan layar itu. Idempoten: bila gerbang sudah bermapping, tidak mengubah apa pun. Pasangannya `spk-manual-gerbang-cabut` di `bersihkan`.',
  hasil: '{ dibuat }  (id mapping yang dibuat; kosong bila gerbang sudah bermapping)',
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      alur: z.string().default('Approval Anggaran (Penawaran)'),
    })
    .strict(),
  urai: () => 'Pasang penyetuju gerbang Dokumentasi SPK Manual (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const t = await titikGerbang(ctx, rc)
    if (t.assignment_id) {
      ctx.log(`Gerbang ${GERBANG_TIPE} sudah bermapping (${t.assignment_name})`)
      // Sisa run skenario yang terputus: ambil alih supaya `bersihkan` tetap mencabutnya.
      return { dibuat: MAPPING_SKENARIO(t.assignment_name) ? (t.assignment_id as string) : '' }
    }
    const f = await ctx.kit.findApprovalFlow(rc, a.alur)
    const m = ctx.ok(
      await ctx.api.send(rc, 'POST', '/approval/assignments', {
        name: 'Dokumentasi SPK Manual — Superintendent (skenario)',
        document_type: GERBANG_TIPE,
        action: 'submit',
        flow_id: f.id,
        steps: [{ step_order: 1, threshold_enabled: false, threshold_rupiah: '0' }],
      }),
      'buat mapping gerbang',
    )
    await pasangStep(ctx, rc, t, m.id)
    ctx.log(`Gerbang ${GERBANG_TIPE} dipasangi mapping ${m.id}`)
    return { dibuat: m.id as string }
  },
})

export const spkManualGerbangCabut = api({
  ringkasan:
    'Kembalikan gerbang Dokumentasi SPK Manual: lepas mapping dari langkah gerbang dan hapus mapping yang dibuat `spk-manual-gerbang` (untuk `bersihkan`). `dibuat` kosong = tidak berbuat apa-apa.',
  argumen: z
    .object({ sebagai: persona.default('mbl.superintendent'), dibuat: z.string().optional() })
    .strict(),
  urai: () => 'Kembalikan gerbang Dokumentasi SPK Manual (di belakang layar)',
  async jalankan(ctx, a) {
    if (!a.dibuat) return
    const rc = await ctx.as(a.sebagai)
    const t = await titikGerbang(ctx, rc)
    if (t.assignment_id === a.dibuat) await pasangStep(ctx, rc, t, null)
    const r = await ctx.api.send(rc, 'DELETE', `/approval/assignments/${a.dibuat}`)
    if (r.status >= 300 && r.status !== 404) throw new Error(`hapus mapping gerbang: ${r.status}`)
    ctx.log('Gerbang dikembalikan tanpa penyetuju')
  },
})

export const spkManualGerbangLepas = api({
  ringkasan:
    'Pastikan gerbang Dokumentasi SPK Manual TANPA penyetuju (untuk `siapkan` skenario yang mengandalkan dokumentasi langsung Disetujui): bila gerbang masih memakai mapping sisa skenario (nama berakhiran "(skenario)"), lepas dan hapus. Mapping buatan admin tidak disentuh — skenario gagal dengan pesan jelas.',
  argumen: z.object({ sebagai: persona.default('mbl.superintendent') }).strict(),
  urai: () => 'Pastikan gerbang Dokumentasi SPK Manual tanpa penyetuju (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const t = await titikGerbang(ctx, rc)
    if (!t.assignment_id) return
    if (!MAPPING_SKENARIO(t.assignment_name))
      throw new Error(
        `Gerbang ${GERBANG_TIPE} memakai mapping "${t.assignment_name}" buatan admin; lepas dulu di Manajemen Workflow`,
      )
    await pasangStep(ctx, rc, t, null)
    const r = await ctx.api.send(rc, 'DELETE', `/approval/assignments/${t.assignment_id}`)
    if (r.status >= 300 && r.status !== 404) throw new Error(`hapus mapping gerbang: ${r.status}`)
    ctx.log(`Mapping sisa skenario ${t.assignment_id} dilepas`)
  },
})

export const spkManualGerbangSetujui = api({
  ringkasan:
    'Setujui permintaan Dokumentasi SPK Manual milik satu Order bila ada yang menunggu (untuk `capai`); tanpa permintaan berjalan, tidak berbuat apa-apa.',
  argumen: z.object({ sebagai: persona.default('mbl.superintendent'), order: id }).strict(),
  urai: () => 'Setujui gerbang dokumentasi (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const res = await ctx.api.get(
      rc,
      `/approval/requests/for-document?document_type=${GERBANG_TIPE}&document_id=${a.order}`,
    )
    const req = res.body?.data ?? res.body
    if (req?.status !== 'PENDING') return
    ctx.ok(
      await ctx.api.send(rc, 'POST', `/approval/requests/${req.id}/act`, {
        decision: 'APPROVE',
        note: 'Uji skenario',
      }),
      'setujui dokumentasi',
    )
  },
})

/** Item backlog PCM milik satu tiket (aktif maupun selesai). */
async function itemBacklog(ctx: BaseCtx, rc: ApiTarget, nomor: string) {
  const res = ctx.ok(
    await ctx.api.get(
      rc,
      `/maintenance/pcm-backlog?status=ALL&search=${encodeURIComponent(nomor)}&page_size=20`,
    ),
    'baca backlog PCM',
  )
  return (res.data ?? []).find((r: Body) => r.complaint?.complaint_number === nomor) as
    | Body
    | undefined
}

export const spkManualBacklog = api({
  ringkasan:
    'Bawa tiket Terbuka (hasil `spk-manual-tiket`) menjadi item backlog Planned Corrective lewat jalur aslinya, semua lewat API (di belakang layar): Order dengan pemeriksaan, mekanik ditugaskan, pemeriksaan diisi dengan rekomendasi MONITOR lalu diselesaikan, dan superintendent menyetujuinya. Order dibuat dari backlog hanya sah bila sumbernya pemeriksaan MONITOR yang disetujui.',
  hasil: '{ id, nomor, status, order_asal }',
  dokumen: (h) => [
    { tabel: 'planned_follow_ups', where: { id: (h as { id: string }).id }, label: 'backlog' },
  ],
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      mekanik: persona.default('mbl.mechanic'),
      tiket: z
        .object({ tiket_id: id, tiket_nomor: z.string(), unit_id: id, bengkel: z.string() })
        .passthrough(),
    })
    .strict(),
  urai: () =>
    'Bawa tiket ke backlog Planned Corrective lewat pemeriksaan MONITOR (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const planner = await ctx.as('mbl.planner')
    const mech = await ctx.as(a.mekanik)
    const ws = await ctx.kit.findWorkshop(planner, a.tiket.bengkel)
    const o = ctx.ok(
      await ctx.api.send(
        planner,
        'POST',
        `/work-orders/complaints/${a.tiket.tiket_id}/create-order`,
        {
          workshop_location_id: ws.id,
        },
      ),
      'buat Order dengan pemeriksaan',
    )
    const orderId = (o.order_id ?? o.id) as string
    const dgn = ctx.ok(
      await ctx.api.send(rc, 'POST', '/work-orders/inspections', {
        order_id: orderId,
        vehicle_id: a.tiket.unit_id,
        assigned_to: await ctx.lib.personaUserId(a.mekanik),
        inspection_kind: 'ENTRY',
      }),
      'tugaskan pemeriksaan',
    )
    ctx.ok(
      await ctx.api.send(mech, 'POST', `/work-orders/inspections/${dgn.id}/start`, {}),
      'mulai pemeriksaan',
    )
    const det = ctx.ok(
      await ctx.api.get(mech, `/work-orders/inspections/${dgn.id}`),
      'baca pemeriksaan',
    )
    const keputusan = (det.decisions ?? []) as Body[]
    ctx.ok(
      await ctx.api.send(mech, 'PUT', `/work-orders/inspections/${dgn.id}/results`, {
        items: keputusan.map((k) => ({
          id: k.detail_id,
          result: 'PROBLEM',
          findings: 'Rem berdecit ringan, belum perlu diganti; dipantau dan dijadwalkan lewat PCM',
          recommendation: 'MONITOR',
        })),
        odometer_at: 1010,
        needs_rpl: false,
      }),
      'isi hasil pemeriksaan MONITOR',
    )
    ctx.ok(
      await ctx.api.send(mech, 'POST', `/work-orders/inspections/${dgn.id}/complete`, {}),
      'selesaikan pemeriksaan',
    )
    const dok = await ctx.api.get(
      rc,
      `/approval/requests/for-document?document_type=DIAGNOSTIC&document_id=${dgn.id}`,
    )
    ctx.log(`persetujuan pemeriksaan: ${dok.status} ${JSON.stringify(dok.body).slice(0, 300)}`)
    const req = dok.body?.data
    if (req?.status === 'PENDING')
      ctx.ok(
        await ctx.api.send(rc, 'POST', `/approval/requests/${req.id}/act`, {
          decision: 'APPROVE',
          note: 'Uji skenario',
        }),
        'setujui pemeriksaan',
      )
    const item = await itemBacklog(ctx, rc, a.tiket.tiket_nomor)
    if (!item) throw new Error(`Item backlog untuk ${a.tiket.tiket_nomor} tidak ditemukan`)
    return {
      id: item.id as string,
      nomor: a.tiket.tiket_nomor,
      status: item.status as string,
      order_asal: (item.source_order?.order_number ?? '') as string,
    }
  },
})

export const spkManualBacklogStatus = api({
  ringkasan:
    'Baca item backlog Planned Corrective satu tiket lewat API dan gagal bila statusnya tidak sama dengan yang diharapkan (mis. COMPLETED setelah dokumentasi SPK Manual disetujui).',
  hasil: '{ status, order }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.superintendent'),
      tiket: z.object({ tiket_nomor: z.string() }).passthrough(),
      harus: z.enum(['BACKLOG', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
    })
    .strict(),
  urai: (a) => `Periksa backlog PCM${a.harus ? ` ${a.harus}` : ''} (di belakang layar)`,
  async jalankan(ctx, a) {
    const item = await itemBacklog(ctx, await ctx.as(a.sebagai), a.tiket.tiket_nomor)
    if (!item) throw new Error(`Item backlog ${a.tiket.tiket_nomor} tidak ditemukan`)
    if (a.harus && item.status !== a.harus)
      throw new Error(`Status backlog ${item.status}, seharusnya ${a.harus}`)
    return { status: item.status as string, order: item.handling_order?.order_number ?? '' }
  },
})
