// bun run check:scenarios — tegakkan skema dan standar skenario (docs/SKEMA-SKENARIO.md).
import { periksaMembuktikan } from './core/membuktikan.ts'
import { bacaSemua } from './core/scenarios.ts'

const semua = bacaSemua()
if (semua.length === 0) {
  console.error('Tidak ada skenario di scenarios/<task>/*.json')
  process.exit(1)
}
let failed = 0
for (const b of semua) {
  const temuan = b.skenario ? periksaMembuktikan(b.skenario) : []
  const gagal = temuan.filter((t) => t.jenis === 'gagal')
  const peringatan = temuan.filter((t) => t.jenis === 'peringatan')
  if (b.masalah.length === 0 && gagal.length === 0) console.log(`✓ ${b.path}`)
  else {
    failed++
    console.log(`✗ ${b.path}`)
  }
  for (const m of b.masalah)
    console.log(`    [${m.aturan}] ${m.path ? `${m.path}: ` : ''}${m.message}`)
  for (const t of gagal) console.log(`    [membuktikan] ${t.path}: ${t.message}`)
  for (const t of peringatan) console.log(`    (peringatan) ${t.path}: ${t.message}`)
}
console.log(`\n${semua.length - failed}/${semua.length} skenario memenuhi standar`)
process.exit(failed ? 1 : 0)
