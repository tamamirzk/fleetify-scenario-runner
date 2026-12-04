import { describe, expect, it } from 'vitest'
import { aksesBacaSaja } from '../src/core/akses.ts'

describe('aksesBacaSaja (panel dari luar laptop)', () => {
  it('menolak semua metode tulis, termasuk endpoint yang tidak ada di daftar', () => {
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE'])
      expect(aksesBacaSaja(m, '/api/run')).toBe(false)
    expect(aksesBacaSaja('POST', '/api/tugas/FMS-1/pindah-qolab')).toBe(false)
  })
  it('mengizinkan GET baca, termasuk terminal sesi', () => {
    expect(aksesBacaSaja('GET', '/api/scenarios')).toBe(true)
    expect(aksesBacaSaja('GET', '/api/kerja/FMS-266/terminal')).toBe(true)
    expect(aksesBacaSaja('HEAD', '/')).toBe(true)
  })
  it('menolak GET yang berefek', () => {
    expect(aksesBacaSaja('GET', '/api/slot/2/nyalakan')).toBe(false)
    expect(aksesBacaSaja('GET', '/api/push')).toBe(false)
  })
})
