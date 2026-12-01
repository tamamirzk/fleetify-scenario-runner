// Aksi pustaka SPK Manual Perawatan Berkala (FMS-266/262): Order dari jadwal di bengkel internal,
// bacaan MR, serah gudang, dan `spk-manual-maju` untuk membawa data ke awal langkah mana pun.
import { z } from 'zod'
import { PERSONA_IDS } from '../core/personas.ts'
import type { BaseCtx, Body } from '../core/types.ts'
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
            part_id: l.part_id,
            item_name: l.part_name,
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

async function campuran(
  ctx: BaseCtx,
  who: z.infer<typeof persona>,
  offerId: string,
  gudang: string,
) {
  const rc = await ctx.as(who)
  const offer = ctx.ok(await ctx.api.get(rc, `/work-orders/offers/${offerId}`), 'baca penawaran')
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
      order: z.object({ order_id: id, offer_id: id, unit_id: id, gudang_id: id }).passthrough(),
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
      await campuran(ctx, 'mbl.planner', o.offer_id, o.gudang_id)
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
