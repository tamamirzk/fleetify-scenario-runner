/**
 * Skrip sisi Backend untuk aksi pustaka `bengkel-*` (skenario Bengkel Terhubung). Dijalankan oleh
 * pustaka dengan cwd = folder Backend slot (memuat .env slot); berkas ini TIDAK menyentuh kode v2:
 * semua modul v2 dimuat lewat jalur absolut dari cwd, jadi alias `@/` di dalam v2 tetap berlaku.
 *
 * Perintah (argumen JSON pertama), hasil JSON satu baris di akhir keluaran diawali `HASIL `:
 *   { "cmd": "antar", "sweep": true }
 *       Mengantar semua event lintas tenant yang belum diterima (menggantikan worker yang tidak
 *       menyala di slot) dan, bila `sweep`, lebih dulu menyapu status/progres WO bengkel eksternal.
 *   { "cmd": "terima", "pesananKlien": "<id>", "bengkel": "<company id>" }
 *       PENGGANTI INTAKE sisi bengkel (belum ada di v2): membuat Order di tenant bengkel
 *       yang ditautkan ke Order klien lalu membalas kiriman dengan ACCEPTED.
 */

const BE = process.cwd()
const impor = (p: string) => import(`${BE}/src/${p}`)

const { registerCrossCompanyEvents } = await impor('crossCompanyEvents.ts')
const { registerApprovables } = await impor('approvables.ts')
const { processCrossCompanyEvent } = await impor('shared/crossCompany/processor.ts')
const { emitCrossCompanyEvent } = await impor('shared/crossCompany/emit.ts')
const { adminPrisma } = await impor('shared/prisma/adminClient.ts')
const { withTenantContext } = await impor('shared/prisma/setTenantContext.ts')
registerApprovables()
registerCrossCompanyEvents()

const args = JSON.parse(process.argv[2] ?? '{}') as Record<string, unknown>

/** Proses semua event yang belum punya receipt, urut; ulangi karena satu event bisa memancarkan event lain. */
async function antarSemua(): Promise<{ diproses: number; tertahan: number }> {
  let diproses = 0
  let tertahan = 0
  for (let putaran = 0; putaran < 6; putaran++) {
    const rows = (await adminPrisma.$queryRaw`
      SELECT e.id::text AS id FROM cross_company_events e
      WHERE NOT EXISTS (SELECT 1 FROM cross_company_event_receipts r WHERE r.event_id = e.id)
      ORDER BY e.created_at, e.sequence`) as { id: string }[]
    if (!rows.length) break
    let maju = 0
    tertahan = 0
    for (const r of rows) {
      try {
        await processCrossCompanyEvent(r.id)
        maju++
        diproses++
      } catch {
        tertahan++
      }
    }
    if (!maju) break
  }
  return { diproses, tertahan }
}

async function main() {
  if (args.cmd === 'antar') {
    let sweep: unknown = null
    if (args.sweep) {
      const ext = await impor('modules/work-order/application/externalWorkOrder.ts')
      const prog = await impor('modules/work-order/application/externalWorkProgress.ts')
      sweep = {
        status: await ext.syncExternalWorkOrderStatuses(),
        progres: await prog.syncExternalWorkProgress(),
      }
    }
    // Sapuan dulu memancarkan event baru; antar sesudahnya.
    return { sweep, ...(await antarSemua()) }
  }

  if (args.cmd === 'terima') {
    const klienOrder = String(args.pesananKlien)
    const bengkel = String(args.bengkel)
    const kiriman = await adminPrisma.orderDispatch.findFirst({
      where: { order_id: klienOrder, vendor_company_id: bengkel },
      orderBy: { attempt: 'desc' },
    })
    if (!kiriman) throw new Error('Kiriman ke bengkel itu tidak ditemukan')
    const klien = String(kiriman.company_id)
    const asal = await adminPrisma.order.findUniqueOrThrow({
      where: { id: klienOrder },
      select: { order_number: true, order_note: true },
    })
    const ada = await adminPrisma.order.findFirst({
      where: { company_id: bengkel, client_order_id: klienOrder },
      select: { id: true, order_number: true },
    })
    let pesanan = ada
    if (!pesanan) {
      // Salin Order FLEETIFY terbaru bengkel sebagai kerangka; hanya identitas dan tautan yang diganti.
      const [dibuat] = (await adminPrisma.$queryRaw`
        INSERT INTO orders
        SELECT (jsonb_populate_record(o, jsonb_build_object(
          'id', gen_random_uuid(),
          'order_number', 'EXT-' || to_char(now(), 'YYMMDDHH24MISS') || '-' || floor(random() * 900 + 100)::int,
          'status', 'OPEN', 'version', 0,
          'vendor_company_id', NULL,
          'order_note', ${`Permintaan klien: Order ${asal.order_number}`}::text,
          'client_company_id', ${klien}::uuid, 'client_order_id', ${klienOrder}::uuid))).*
        FROM orders o
        WHERE o.company_id = ${bengkel}::uuid AND o.execution_recording = 'FLEETIFY'
          AND o.created_by IS NOT NULL AND o.client_order_id IS NULL
        ORDER BY o.created_at DESC LIMIT 1
        RETURNING id::text AS id, order_number`) as { id: string; order_number: string }[]
      if (!dibuat) throw new Error('Bengkel tidak punya Order untuk dijadikan kerangka')
      pesanan = dibuat
    }
    // Balasan bengkel: terima kiriman (sama seperti yang kelak dikirim intake sisi bengkel).
    if (kiriman.status === 'SENT') {
      await withTenantContext(bengkel, (tx: unknown) =>
        emitCrossCompanyEvent(tx, bengkel, {
          targetCompanyId: klien,
          eventKey: 'svm.order.dispatch_response',
          streamKey: `order-dispatch-response:${klienOrder}`,
          payload: {
            order_id: klienOrder,
            attempt: kiriman.attempt,
            decision: 'ACCEPTED',
            note: 'Diterima bengkel (uji skenario)',
          },
        }),
      )
    }
    const antar = await antarSemua()
    return { orderBengkelId: pesanan.id, orderBengkelNomor: pesanan.order_number, ...antar }
  }

  throw new Error(`Perintah tidak dikenal: ${String(args.cmd)}`)
}

try {
  const hasil = await main()
  console.log(`HASIL ${JSON.stringify(hasil)}`)
  await adminPrisma.$disconnect()
  process.exit(0)
} catch (e) {
  console.error(`GALAT ${(e as Error).message}`)
  process.exit(1)
}
