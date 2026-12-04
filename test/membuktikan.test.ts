import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { jumlahKriteria, periksaMembuktikan } from '../src/core/membuktikan.ts'
import { stepInfo } from '../src/core/scenarios.ts'
import { LangkahSchema } from '../src/core/skema.ts'

const langkah = (membuktikan?: string[]) => ({
  id: 'buat',
  judul: 'Putri membuat order',
  harusTerlihat: 'Order terbit',
  aksi: [{ buka: '/' }],
  ...(membuktikan ? { membuktikan } : {}),
})

describe('membuktikan per langkah', () => {
  it('skema menerima <KEY>#<nomor> dan menolak format salah', () => {
    expect(LangkahSchema.safeParse(langkah(['FMS-266#3', 'BUG-7#1'])).success).toBe(true)
    for (const salah of ['FMS-266', 'FMS-266#0', 'fms-266#1', 'FMS-266#a', '#1'])
      expect(LangkahSchema.safeParse(langkah([salah])).success).toBe(false)
    expect(LangkahSchema.safeParse(langkah([])).success).toBe(false)
  })

  it('diteruskan ke info langkah (result.json) hanya bila diisi', () => {
    const s = LangkahSchema.parse(langkah(['FMS-266#3']))
    expect(stepInfo(s, 0).membuktikan).toEqual(['FMS-266#3'])
    expect('membuktikan' in stepInfo(LangkahSchema.parse(langkah()), 0)).toBe(false)
  })

  it('peringatan bila KEY tak ada di tiket, gagal bila nomor melebihi kriteria', () => {
    const s = LangkahSchema.parse(langkah(['FMS-266#3', 'FMS-262#5', 'FMS-999#1']))
    const t = periksaMembuktikan(
      { tiket: ['FMS-266', 'FMS-262'], langkah: [s] },
      (k) => ({ 'FMS-266': 4, 'FMS-262': 4 })[k] ?? null,
    )
    expect(t.filter((x) => x.jenis === 'gagal').map((x) => x.message)).toEqual([
      expect.stringContaining('FMS-262#5'),
    ])
    expect(t.filter((x) => x.jenis === 'peringatan').map((x) => x.message)).toEqual([
      expect.stringContaining('FMS-999#1'),
    ])
  })

  it('jumlahKriteria membaca verifikasi kerja.json; null bila tak ada', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kerja-'))
    mkdirSync(path.join(dir, 'FMS-1'))
    writeFileSync(path.join(dir, 'FMS-1', 'kerja.json'), JSON.stringify({ verifikasi: [{}, {}] }))
    expect(jumlahKriteria('FMS-1', dir)).toBe(2)
    expect(jumlahKriteria('FMS-2', dir)).toBeNull()
  })
})
