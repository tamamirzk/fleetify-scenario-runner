// Status hasil per skenario: putusan dari jalan terakhir, basi dari commit baru, penghitung tiruan.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  alasanGagal,
  hitungCommitBaru,
  hitungTiruan,
  kosongkanCacheHasil,
  susunHasil,
} from '../src/core/hasil.ts'

const langkah = (n: number, status: string, error: string | null = null) =>
  ({ n, id: `l${n}`, status, error }) as never
const jalan = (status: string, extra = {}) =>
  ({
    run_id: 's/2026-12-01T00-00-00',
    status,
    ended_at: '2026-12-01T00:00:00Z',
    error: null,
    steps: [],
    ...extra,
  }) as never

describe('susunHasil', () => {
  it('tanpa jalan = belum', () => {
    expect(susunHasil(null, 5, 0)).toMatchObject({ status: 'belum', run_id: null })
  })
  it('selesai tanpa commit baru = lulus; commit tak diketahui tetap lulus', () => {
    expect(susunHasil(jalan('selesai'), 0, 1)).toMatchObject({ status: 'lulus', tiruan: 1 })
    expect(susunHasil(jalan('selesai'), null, 0).status).toBe('lulus')
  })
  it('selesai dengan commit baru = basi, alasan memuat jumlah', () => {
    const h = susunHasil(jalan('selesai'), 7, 0)
    expect(h.status).toBe('basi')
    expect(h.alasan).toContain('7 commit')
  })
  it('gagal memakai error run, lalu langkah gagal pertama', () => {
    expect(susunHasil(jalan('gagal', { error: 'meledak' }), 3, 0)).toMatchObject({
      status: 'gagal',
      alasan: 'meledak',
    })
    const j = jalan('gagal', { steps: [langkah(1, 'lulus'), langkah(2, 'gagal', 'tombol hilang')] })
    expect(susunHasil(j, 0, 0).alasan).toBe('Langkah 2 (l2): tombol hilang')
  })
})

describe('alasanGagal', () => {
  it('tidak menebak bila tak ada galat', () => {
    expect(alasanGagal({ error: null, steps: [langkah(1, 'lulus')] })).toBeNull()
  })
})

describe('hitungTiruan', () => {
  const s = {
    langkah: [
      { id: 'a', aksi: [{ klik: 'ok' }] },
      { id: 'b', aksi: [{ klik: 'ok' }], capai: [{ api: 'bengkel-terima', order: 'o' }] },
      { id: 'c', aksi: [{ api: 'bengkel-antar' }, { api: 'bengkel-terima', order: 'o' }] },
    ],
  } as never
  it('menghitung langkah (bukan aksi) berpenanda pengecualianDb; null aman', () => {
    expect(hitungTiruan(s)).toBe(2)
    expect(hitungTiruan(null)).toBe(0)
  })
})

describe('hitungCommitBaru', () => {
  beforeEach(kosongkanCacheHasil)
  it('cache 60 dtk, kedaluwarsa sesudahnya', () => {
    let n = 0
    const jalankan = () => ++n
    expect(hitungCommitBaru('t', '/r', 1000, jalankan)).toBe(1)
    expect(hitungCommitBaru('t', '/r', 30_000, jalankan)).toBe(1)
    expect(hitungCommitBaru('t', '/r', 62_000, jalankan)).toBe(2)
  })
  it('repo tak ada = null tanpa crash', () => {
    expect(hitungCommitBaru('2026-01-01', '/tidak/ada')).toBeNull()
  })
})
