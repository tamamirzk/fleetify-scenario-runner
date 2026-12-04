// Data ringkas halaman Kerja: buktiRingkas, tidak-dibuat, judul, --mengganti, ringkasan tiket,
// peringatan statusSingkat, dan fallback panel untuk data lama (kalimat pertama + selengkapnya).
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const T = vi.hoisted(() => {
  const fs = process.getBuiltinModule('node:fs')
  const os = process.getBuiltinModule('node:os')
  const pth = process.getBuiltinModule('node:path')
  const base = fs.realpathSync(fs.mkdtempSync(pth.join(os.tmpdir(), 'kerja-ringkas-')))
  process.env.RUNNER_KERJA_DIR = pth.join(base, 'kerja')
  return { kerja: pth.join(base, 'kerja') }
})

import { ringkasTeks, tabelBukti } from '../panel/js/kerja.js'
import { bacaKerja, simpanKerja } from '../src/core/kerja.ts'
import { catatBanyak, statusSingkat } from '../src/core/kerja-aksi.ts'
import { buktiKriteria } from '../src/core/kerja-bukti.ts'
import { kerjaLokal } from '../src/core/kerja-lokal.ts'

function baru(key: string) {
  mkdirSync(T.kerja, { recursive: true })
  simpanKerja(kerjaLokal(key, 'Judul', 'tes', new Date().toISOString()))
}
const jalan = (...a: string[]) =>
  spawnSync('bun', ['src/kerja.ts', ...a], {
    encoding: 'utf8',
    env: { ...process.env, RUNNER_KERJA_DIR: T.kerja },
  })

describe('cek: buktiRingkas dan tidak-dibuat', () => {
  it('CLI menyimpan --ringkas dan menolak lebih dari 60 karakter', () => {
    baru('BUG-11')
    let r = jalan(
      'cek',
      'BUG-11',
      'lulus',
      'K1',
      'bukti panjang sekali',
      '--ringkas',
      'Layar 1 · API 400',
    )
    expect(r.status).toBe(0)
    expect(bacaKerja('BUG-11').verifikasi[0]).toMatchObject({
      bukti: 'bukti panjang sekali',
      buktiRingkas: 'Layar 1 · API 400',
    })
    r = jalan('cek', 'BUG-11', 'lulus', 'K1', 'x', '--ringkas', 'x'.repeat(61))
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toContain('maks 60')
  })
  it('tidak-dibuat wajib beralasan dan tampil sebagai baris ⊘ di tabel', () => {
    baru('BUG-12')
    expect(jalan('cek', 'BUG-12', 'tidak-dibuat', 'Menu X').status).not.toBe(0)
    expect(jalan('cek', 'BUG-12', 'tidak-dibuat', 'Menu X', 'cakupan SPK saja').status).toBe(0)
    const k = bacaKerja('BUG-12')
    expect(k.verifikasi[0]).toMatchObject({ hasil: 'tidak-dibuat', alasan: 'cakupan SPK saja' })
    const bukti = buktiKriteria(k, [])
    expect(bukti[0]).toMatchObject({ status: 'tidak-dibuat', alasan: 'cakupan SPK saja' })
    const h = tabelBukti({ kerja: k, bukti })
    expect(h).toContain('⊘ tidak dibuat')
    expect(h).toContain('cakupan SPK saja')
    expect(h).toContain('<td class="dim">—</td>')
  })
  it('catat-banyak membawa ringkas dan alasan', () => {
    baru('BUG-13')
    const { kerja } = catatBanyak('BUG-13', [
      { jenis: 'cek', hasil: 'lulus', kriteria: 'A', bukti: 'panjang', ringkas: 'Q1 = 0' },
      { jenis: 'cek', hasil: 'tidak-dibuat', kriteria: 'B', alasan: 'ditunda' },
    ])
    expect(kerja.verifikasi.map((v) => v.buktiRingkas)).toEqual(['Q1 = 0', undefined])
    expect(kerja.verifikasi[1]?.alasan).toBe('ditunda')
  })
})

describe('judul dan --mengganti', () => {
  it('temuan dan pertanyaan menyimpan --judul (maks 80)', () => {
    baru('BUG-14')
    baru('BUG-15')
    expect(jalan('tanya', 'BUG-14', 'Isi panjang?', '--judul', 'Judul pendek').status).toBe(0)
    expect(bacaKerja('BUG-14').pertanyaan[0]?.judul).toBe('Judul pendek')
    const k = catatBanyak('BUG-14', [
      { jenis: 'temuan', tipe: 'risiko', teks: 'Panjang sekali', judul: 'Risiko A' },
    ]).kerja
    expect(k.temuan?.[0]?.judul).toBe('Risiko A')
    expect(jalan('tanya', 'BUG-15', 'x', '--judul', 'y'.repeat(81)).status).not.toBe(0)
  })
  it('putuskan --mengganti menandai butir lama; tidak boleh ganda atau butir tak ada', () => {
    baru('BUG-16')
    jalan('putuskan', 'BUG-16', 'Asumsi 1', '--oleh', 'tams')
    expect(
      jalan('putuskan', 'BUG-16', 'Asumsi 2', '--oleh', 'tams', '--mengganti', '1').status,
    ).toBe(0)
    const k = bacaKerja('BUG-16')
    expect(k.keputusan[0]?.diganti).toBe(2)
    expect(k.keputusan[1]?.diganti).toBeUndefined()
    expect(
      jalan('putuskan', 'BUG-16', 'Asumsi 3', '--oleh', 'tams', '--mengganti', '1').status,
    ).not.toBe(0)
    expect(
      jalan('putuskan', 'BUG-16', 'Asumsi 3', '--oleh', 'tams', '--mengganti', '9').status,
    ).not.toBe(0)
  })
})

describe('ringkasan tiket', () => {
  it('kerja ringkas menyimpan dan memadukan bagian yang tidak diberikan', () => {
    baru('BUG-17')
    expect(jalan('ringkas', 'BUG-17', '--epik', 'E').status).not.toBe(0)
    const r = jalan(
      'ringkas',
      'BUG-17',
      '--masalah',
      'M',
      '--diminta',
      'D',
      '--pelapor',
      'Rafli',
      '--terkait',
      'FMS-262:gerbang',
    )
    expect(r.status).toBe(0)
    jalan('ringkas', 'BUG-17', '--epik', 'Alamui')
    expect(bacaKerja('BUG-17').ringkas).toEqual({
      masalah: 'M',
      diminta: 'D',
      pelapor: 'Rafli',
      epik: 'Alamui',
      terkait: [{ key: 'FMS-262', judul: 'gerbang' }],
    })
  })
  it('statusSingkat memperingatkan lulus tanpa buktiRingkas dan ringkasan kosong', () => {
    baru('BUG-18')
    catatBanyak('BUG-18', [{ jenis: 'cek', hasil: 'lulus', kriteria: 'A', bukti: 'x' }])
    const s = statusSingkat(bacaKerja('BUG-18'))
    expect(s).toContain('1 kriteria lulus tanpa buktiRingkas')
    expect(s).toContain('ringkasan tiket belum diisi')
    catatBanyak('BUG-18', [
      { jenis: 'cek', hasil: 'lulus', kriteria: 'A', bukti: 'x', ringkas: 'ok' },
      { jenis: 'ringkas', masalah: 'M', diminta: 'D' },
    ])
    const t = statusSingkat(bacaKerja('BUG-18'))
    expect(t).not.toContain('buktiRingkas')
    expect(t).not.toContain('ringkasan tiket belum')
  })
})

describe('fallback panel untuk data lama', () => {
  it('ringkasTeks: kalimat pertama dipotong; lebih = ada yang disembunyikan', () => {
    expect(ringkasTeks('Satu kalimat. Dua kalimat.')).toEqual({
      pendek: 'Satu kalimat.',
      lebih: true,
    })
    expect(ringkasTeks('Tanpa titik')).toEqual({ pendek: 'Tanpa titik', lebih: false })
    const p = ringkasTeks('x'.repeat(200), 60)
    expect(p.pendek).toHaveLength(60)
    expect(p.pendek?.endsWith('…')).toBe(true)
    expect(p.lebih).toBe(true)
  })
  it('tabel: bukti lama panjang dipotong + selengkapnya; buktiRingkas dipakai bila ada', () => {
    const panjang =
      'Runtime slot 3: PNW disetujui. Hanya MR berisi 1 baris. Sisanya panjang sekali lagi.'
    const k = { key: 'FMS-1', verifikasi: [] }
    const baris = (extra: object) => ({
      no: 1,
      kriteria: 'A',
      status: 'lulus',
      hasil: 'lulus',
      bukti: panjang,
      ringkas: '',
      alasan: '',
      skenario: [],
      ...extra,
    })
    const lama = tabelBukti({ kerja: k, bukti: [baris({})] })
    expect(lama).toContain('Runtime slot 3: PNW disetujui.')
    expect(lama).not.toContain('Hanya MR')
    expect(lama).toContain('selengkapnya')
    const buka = tabelBukti({ kerja: k, bukti: [baris({})] }, new Set(['kb-1']))
    expect(buka).toContain('Hanya MR berisi 1 baris')
    const baru2 = tabelBukti({ kerja: k, bukti: [baris({ ringkas: 'Query 2 = 0' })] })
    expect(baru2).toContain('Query 2 = 0')
    expect(baru2).not.toContain('Runtime slot 3')
  })
})
