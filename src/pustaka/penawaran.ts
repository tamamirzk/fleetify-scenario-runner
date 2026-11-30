// Aksi pustaka penawaran (REQ-2): draf penawaran awal segar, barang ban, katalog yang bisa
// diimpor, tempel ratusan baris ke kotak impor, dan unduhan berkas yang diperiksa.
import { z } from 'zod'
import { PERSONA_IDS } from '../core/personas.ts'
import { pola } from '../core/placeholder.ts'
import { cariLocator } from '../core/sasaran.ts'
import { type Sasaran, SasaranSchema } from '../core/skema.ts'
import type { Body } from '../core/types.ts'
import { api, layar } from './types.ts'

const persona = z.enum(PERSONA_IDS)
const id = z.string().min(1)

export const penawaranDraf = api({
  ringkasan:
    'Siapkan draf penawaran AWAL yang kosong di Order baru (bukan Perawatan Berkala): tiket dilaporkan dan disetujui, Order dibuat tanpa pemeriksaan, lalu penawaran diterbitkan tanpa baris dan tanpa gudang.',
  hasil: '{ id, nomor, order_id, order_nomor, tiket_id }',
  dokumen: (h) => [{ tabel: 'work_order_offers', where: { id: (h as { id: string }).id } }],
  argumen: z
    .object({
      sebagai: persona.default('mbl.planner'),
      pelapor: persona.default('mbl.mcr'),
      penyetuju: persona.default('mbl.dispatcher'),
      unit: z.string().min(2).default('DT-014').describe('nomor lambung, mis. "DT-014"'),
      bengkel: z.string().min(2).default('Workshop Site Alpha'),
      judul: z.string().min(3).describe('judul tiket; unik per jalan, mis. memuat {stempel}'),
    })
    .strict(),
  urai: () => 'Siapkan tiket, Order, dan draf penawaran kosong (di belakang layar)',
  async jalankan(ctx, a) {
    const pel = await ctx.as(a.pelapor)
    const veh = await ctx.kit.findVehicle(pel, a.unit)
    const tiket = ctx.ok(
      await ctx.api.send(pel, 'POST', '/work-orders/complaints', {
        vehicle_id: veh.id,
        location_id: veh.location_id ?? veh.location?.id ?? null,
        title: a.judul,
        description: 'Disiapkan Scenario Runner untuk uji impor penawaran.',
        attributes: { location: a.bengkel },
        attachments: [{ name: 'unit.jpg', url: ctx.kit.photoUrl('unit') }],
      }),
      'buat tiket',
    )
    const url = `/approval/requests/for-document?document_type=VEHICLE_COMPLAINT&document_id=${tiket.id}`
    const req = (await ctx.api.get(pel, url)).body?.data
    if (req?.status === 'PENDING')
      ctx.ok(
        await ctx.api.send(await ctx.as(a.penyetuju), 'POST', `/approval/requests/${req.id}/act`, {
          decision: 'APPROVE',
          note: 'Uji skenario',
        }),
        'setujui tiket',
      )
    const rc = await ctx.as(a.sebagai)
    const ws = await ctx.kit.findWorkshop(rc, a.bengkel)
    const order = ctx.ok(
      await ctx.api.send(rc, 'POST', `/work-orders/complaints/${tiket.id}/create-order`, {
        workshop_location_id: ws.id,
        vendor_company_id: null,
        service_mode: 'WORKSHOP',
        inspection_policy: 'SKIPPED',
        inspection_skip_reason: 'Uji impor penawaran: daftar part sudah diketahui',
      }),
      'buat Order',
    )
    const orderId = order.order_id as string
    const offer = ctx.ok(
      await ctx.api.send(rc, 'POST', `/work-orders/orders/${orderId}/issue-offer`, {
        lines: [],
        seed_from_rpl: false,
      }),
      'terbitkan penawaran',
    )
    if (offer.status !== 'DRAFT') throw new Error(`Penawaran baru berstatus ${offer.status}`)
    const o = ctx.ok(await ctx.api.get(rc, `/work-orders/order-list/${orderId}`), 'baca Order')
    ctx.log(`Draf ${offer.offer_number ?? offer.id} di ${o.order_number}`)
    return {
      id: offer.id,
      nomor: offer.offer_number ?? offer.id,
      order_id: orderId,
      order_nomor: o.order_number,
      tiket_id: tiket.id,
    }
  },
})

export const barangBan = api({
  ringkasan: 'Cari satu barang ban (kategori ban) di katalog lewat API, untuk kasus yang ditolak.',
  hasil: '{ id, sku, nama }',
  argumen: z.object({ sebagai: persona.default('mbl.planner') }).strict(),
  urai: () => 'Cari barang ban di katalog (di belakang layar)',
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const res = ctx.ok(
      await ctx.api.get(rc, '/inventory/items?tire_only=true&per_page=25'),
      'cari barang ban',
    )
    const row = ctx.lib.rows(res).find((r) => r.sku)
    if (!row) throw new Error('Tidak ada barang ban di katalog')
    return { id: row.id, sku: row.sku, nama: row.name }
  },
})

const barisImpor = (skus: readonly string[], qty = '1') =>
  skus.map((sku, i) => ({ row: i + 1, sku, qty, price: '', note: '' }))

export const katalogImpor = api({
  ringkasan:
    'Kumpulkan SKU katalog (suku cadang dan bahan habis pakai, tanpa alat) yang bisa diimpor ke sebuah penawaran: daftar barang dibaca lewat API, lalu disaring dengan pratinjau impor penawaran itu (hanya Siap/Diperiksa yang diambil).',
  hasil: '{ sku: string[], jumlah }',
  argumen: z
    .object({
      sebagai: persona.default('mbl.planner'),
      penawaran: id,
      gudang: id.describe('id gudang untuk pratinjau stok'),
      maks: z
        .number()
        .int()
        .positive()
        .max(500)
        .default(150)
        .describe('banyak SKU yang diambil; gagal bila katalog punya lebih sedikit'),
    })
    .strict(),
  urai: (a) => `Kumpulkan hingga ${a.maks} SKU katalog yang bisa diimpor (di belakang layar)`,
  async jalankan(ctx, a) {
    const rc = await ctx.as(a.sebagai)
    const skus = new Set<string>()
    // Alat (TOOL) tidak ditawarkan sebagai part pekerjaan; hanya suku cadang dan bahan habis pakai.
    for (const kind of ['SPAREPART', 'CONSUMABLE'])
      for (let page = 1; page <= 20 && skus.size < 500; page++) {
        const res = ctx.ok(
          await ctx.api.get(
            rc,
            `/inventory/items?per_page=100&page=${page}&sort_by=sku&item_kind=${kind}`,
          ),
          'daftar barang',
        )
        const rows = ctx.lib.rows(res)
        for (const r of rows) if (r.sku) skus.add(String(r.sku))
        if (rows.length < 100) break
      }
    const kandidat = [...skus].slice(0, 500)
    if (kandidat.length === 0) throw new Error('Katalog barang kosong')
    const pre = ctx.ok(
      await ctx.api.send(rc, 'POST', `/work-orders/offers/${a.penawaran}/import-preview`, {
        mode: 'REPLACE',
        warehouse_id: a.gudang,
        rows: barisImpor(kandidat),
      }),
      'pratinjau impor',
    )
    const lolos = ((pre.rows ?? []) as Body[])
      .filter((r) => r.status !== 'REJECTED')
      .map((r) => String(r.sku))
      .slice(0, a.maks)
    if (lolos.length < a.maks)
      throw new Error(
        `Katalog hanya punya ${lolos.length} SKU yang bisa diimpor, kurang dari ${a.maks}`,
      )
    ctx.log(`${lolos.length} SKU bisa diimpor dari ${kandidat.length} di katalog`)
    return { sku: lolos, jumlah: lolos.length }
  },
})

export const tempelImpor = layar({
  ringkasan:
    'Isi kotak "Tempel dari spreadsheet" di dialog impor penawaran dengan N baris "SKU<tab>Qty" yang dibangkitkan dari daftar SKU (berulang bila N lebih banyak dari SKU-nya).',
  argumen: z
    .object({
      sku: z.array(z.string().min(1)).min(1).describe('daftar SKU, mis. "{katalog.sku}"'),
      baris: z.number().int().positive().max(500).describe('banyak baris yang ditempel'),
      qty: z.string().regex(/^\d+$/).default('1'),
      judul: z.boolean().default(true).describe('sertakan baris judul "SKU<tab>Qty"'),
    })
    .strict(),
  urai: (a) => `Tempel ${a.baris} baris ke kotak impor`,
  async jalankan(ctx, a) {
    const { page, k } = ctx
    const isi = Array.from({ length: a.baris }, (_, i) => `${a.sku[i % a.sku.length]}\t${a.qty}`)
    const teks = [...(a.judul ? ['SKU\tQty'] : []), ...isi].join('\n')
    const kotak = page
      .getByRole('dialog')
      .getByRole('textbox', { name: 'Tempel dari spreadsheet' })
      .first()
    await k.fill(page, kotak, teks, 2500)
    await ctx.wait(1500)
  },
})

export const unduhBerkas = layar({
  ringkasan:
    'Klik sasaran yang memicu unduhan, tunggu unduhannya, dan gagal bila tidak ada berkas atau namanya tidak cocok.',
  hasil: '{ nama } nama berkas yang diunduh',
  argumen: z
    .object({
      klik: SasaranSchema,
      nama: z.string().default('/\\.xlsx$/').describe('teks atau "/regex/" nama berkas'),
      batas: z.number().int().positive().default(20_000),
    })
    .strict(),
  urai: () => 'Unduh berkas dan periksa namanya',
  async jalankan(ctx, a) {
    const { page, k } = ctx
    const tunggu = page.waitForEvent('download', { timeout: a.batas })
    await k.click(page, cariLocator(page, a.klik as Sasaran), 2500)
    const d = await tunggu
    const nama = d.suggestedFilename()
    const p = pola(a.nama)
    const cocok = typeof p === 'string' ? nama.includes(p) : p.test(nama)
    if (!cocok) throw new Error(`Berkas terunduh "${nama}" tidak cocok dengan ${a.nama}`)
    const gagal = await d.failure()
    if (gagal) throw new Error(`Unduhan ${nama} gagal: ${gagal}`)
    ctx.log(`Berkas terunduh: ${nama}`)
    await ctx.wait(1500)
    return { nama }
  },
})
