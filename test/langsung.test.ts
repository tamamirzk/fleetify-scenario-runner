// Penggabung jalan langsung + kerangka tonton (panel/js/tonton.js): satu bentuk data untuk pemutar,
// rincian, dan peta jalur di mode langsung.
import { describe, expect, test } from 'vitest'
import { gabungLangsung, langkahAktifN, susunPeta } from '../panel/js/tonton.js'

const step = (n: number, status: string, extra: object = {}) => ({
  n,
  title: `L${n}`,
  expect: 'x',
  status,
  membuktikan: n === 2 ? ['FMS-1#1'] : [],
  aksi: [{ teks: 'a', status: 'selesai', ms: 5 }],
  ...extra,
})

describe('gabungLangsung', () => {
  const run = {
    run_id: 's/1',
    status: 'berjalan',
    current_step: 1,
    steps: [step(1, 'lulus', { shot: 's1.png' }), step(2, 'berjalan'), step(3, 'menunggu')],
  }
  test('status langkah langsung dipetakan; yang belum jalan = belum', () => {
    const l = gabungLangsung(run, null)
    expect(l.map((x: { status: string }) => x.status)).toEqual(['lulus', 'berjalan', 'belum'])
    expect(l[0]?.shot).toBe('s1.png')
    expect(l[1]?.requests).toEqual([])
    expect(l[1]?.galat).toEqual([])
  })
  test('tiruan diambil dari kerangka; tanpa kerangka tetap jalan', () => {
    const ker = { ringkas: { langkah: [{}, { tiruan: true }, {}] } }
    expect(gabungLangsung(run, ker)[1]?.tiruan).toBe(true)
    expect(gabungLangsung(run, null)[1]?.tiruan).toBe(false)
  })
  test('tanpa langkah di jalan, kerangka dipakai; keduanya kosong = []', () => {
    expect(gabungLangsung({ steps: [] }, { langkah: [{ n: 1, title: 'a' }] })).toHaveLength(1)
    expect(gabungLangsung(null, null)).toEqual([])
  })
  test('peta jalur dari langkah langsung memakai tiket kerangka', () => {
    const peta = susunPeta(gabungLangsung(run, null), ['FMS-1'], { 'FMS-1': { judul: 'Tiket' } })
    expect(peta[0]?.key).toBe('FMS-1')
    expect(peta[0]?.judul).toBe('Tiket')
    expect(peta[0]?.sel[1]?.label).toBe('1')
  })
})

describe('langkahAktifN', () => {
  test('mengikuti current_step; bila belum mulai, langkah awal', () => {
    expect(langkahAktifN({ current_step: 2, steps: [] })).toBe(3)
    expect(
      langkahAktifN({
        current_step: null,
        from_step: 1,
        status: 'siap',
        steps: [step(1, 'menunggu'), step(2, 'menunggu')],
      }),
    ).toBe(2)
    expect(langkahAktifN(null)).toBe(1)
  })
})
