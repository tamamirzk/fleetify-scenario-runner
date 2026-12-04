// `kerja catat-banyak` dan `statusSingkat` (CLI rapi). Kerja sementara di folder temp.
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const T = vi.hoisted(() => {
  const fs = process.getBuiltinModule('node:fs')
  const os = process.getBuiltinModule('node:os')
  const pth = process.getBuiltinModule('node:path')
  const base = fs.realpathSync(fs.mkdtempSync(pth.join(os.tmpdir(), 'catat-banyak-')))
  process.env.RUNNER_KERJA_DIR = pth.join(base, 'kerja')
  return { base, kerja: pth.join(base, 'kerja') }
})

import { bacaKerja, simpanKerja } from '../src/core/kerja.ts'
import { catatBanyak, statusSingkat } from '../src/core/kerja-aksi.ts'
import { kerjaLokal } from '../src/core/kerja-lokal.ts'

function baru(key: string) {
  mkdirSync(T.kerja, { recursive: true })
  simpanKerja(kerjaLokal(key, 'Judul', 'tes', new Date().toISOString()))
}

describe('catatBanyak', () => {
  it('menerapkan semua catatan berurutan dalam satu simpan', () => {
    baru('BUG-1')
    const { kerja, jumlah } = catatBanyak('BUG-1', [
      { jenis: 'masalah', teks: 'Masalah x', penyebab: 'karena y' },
      { jenis: 'temuan', tipe: 'penyebab', teks: 'Akar masalah' },
      { jenis: 'lakukan', teks: 'Rencana', rencana: true },
      { jenis: 'lakukan', teks: 'Beres', commit: 'abc1234' },
      { jenis: 'putuskan', teks: 'Pilih A', alasan: 'lebih aman' },
      { jenis: 'cek', hasil: 'belum', kriteria: 'Kriteria 1', bukti: 'cara' },
      { jenis: 'cek', hasil: 'lulus', kriteria: 'Kriteria 1', bukti: 'ok' },
    ])
    expect(jumlah).toBe(7)
    expect(kerja.masalah?.penyebab).toBe('karena y')
    expect(kerja.temuan).toHaveLength(1)
    expect(kerja.dilakukan?.map((d) => d.id)).toEqual([1, 2])
    expect(kerja.dilakukan?.[1]?.commit).toBe('abc1234')
    expect(kerja.keputusan.at(-1)?.oleh).toBe('ai')
    expect(kerja.verifikasi).toHaveLength(1)
    expect(kerja.verifikasi[0]?.hasil).toBe('lulus')
  })

  it('satu catatan tidak sah = tidak ada yang diterapkan', () => {
    baru('BUG-2')
    const sebelum = bacaKerja('BUG-2')
    expect(() =>
      catatBanyak('BUG-2', [
        { jenis: 'lakukan', teks: 'bagus' },
        { jenis: 'putuskan', teks: 'tanpa alasan' },
      ]),
    ).toThrow(/alasan/)
    expect(() =>
      catatBanyak('BUG-2', [{ jenis: 'lakukan', teks: 'ok' }, { jenis: 'aneh' }]),
    ).toThrow(/tidak sah/)
    expect(() => catatBanyak('BUG-2', [])).toThrow()
    const sesudah = bacaKerja('BUG-2')
    expect(sesudah.dilakukan ?? []).toEqual(sebelum.dilakukan ?? [])
    expect(sesudah.keputusan).toEqual(sebelum.keputusan)
  })
})

describe('statusSingkat', () => {
  it('memuat tahap, kriteria n/m, sesi, slot, butir terbuka', () => {
    baru('BUG-3')
    catatBanyak('BUG-3', [
      { jenis: 'cek', hasil: 'lulus', kriteria: 'A' },
      { jenis: 'cek', hasil: 'belum', kriteria: 'B' },
    ])
    const s = statusSingkat(bacaKerja('BUG-3'))
    expect(s.split('\n').filter((l) => !l.startsWith('  !'))).toHaveLength(2)
    expect(s).toContain('BUG-3')
    expect(s).toContain('kriteria 1/2')
    expect(s).toContain('sesi -')
    expect(s).toContain('1 kriteria belum lulus')
  })
})

describe('CLI', () => {
  const jalan = (...a: string[]) =>
    spawnSync('bun', ['src/kerja.ts', ...a], {
      encoding: 'utf8',
      env: { ...process.env, RUNNER_KERJA_DIR: T.kerja },
    })

  it('lihat --singkat, perintah tulis, dan catat-banyak dari berkas mencetak status', () => {
    baru('BUG-4')
    const s = jalan('lihat', 'BUG-4', '--singkat')
    expect(s.stdout).toContain('kriteria 0/0')
    const t = jalan('lakukan', 'BUG-4', 'sesuatu')
    expect(t.stdout).toContain('✓ dilakukan #1')
    expect(t.stdout).toContain('BUG-4 ·')
    writeFileSync(
      `${T.base}/c.json`,
      JSON.stringify([{ jenis: 'cek', hasil: 'belum', kriteria: 'K' }]),
    )
    const b = jalan('catat-banyak', 'BUG-4', `${T.base}/c.json`)
    expect(b.stdout).toContain('✓ 1 catatan diterapkan')
    expect(b.stdout).toContain('kriteria 0/1')
    writeFileSync(`${T.base}/d.json`, '[{"jenis":"cek","hasil":"x","kriteria":"K"}]')
    const g = jalan('catat-banyak', 'BUG-4', `${T.base}/d.json`)
    expect(g.status).toBe(1)
    expect(bacaKerja('BUG-4').verifikasi).toHaveLength(1)
  })
})
