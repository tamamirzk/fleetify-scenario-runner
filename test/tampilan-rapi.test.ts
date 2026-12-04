// Fungsi murni tampilan rapi: pembersih markdown terminal, ekor blok, deteksi arsip, chip tiket,
// tanda kriteria, render terminal bersama, pita lingkungan, antrean.
import { describe, expect, it } from 'vitest'
import { tandaKriteria } from '../panel/js/alur-modul.js'
import { alasanTanpaThumb, ringkasChip } from '../panel/js/galeri.js'
import { barisTerminalHtml, kelasBaris } from '../panel/js/terminal.js'
import { butirAntrean, pitaKesehatan } from '../panel/js/workspace.js'
import { cocokPola, tiketDiarsipkan } from '../src/core/arsip.ts'
import { bersihkanMarkdown, ekorBlok } from '../src/core/transkrip.ts'

describe('bersihkanMarkdown', () => {
  it('membuang **, `, heading, dan tautan', () => {
    expect(bersihkanMarkdown('## Hasil **penting** di `a.ts`')).toBe('Hasil penting di a.ts')
    expect(bersihkanMarkdown('lihat [dokumen](http://x/y) ya')).toBe('lihat dokumen ya')
    expect(bersihkanMarkdown('```ts')).toBe('')
    expect(bersihkanMarkdown('teks biasa')).toBe('teks biasa')
  })
})

describe('ekorBlok', () => {
  it('mengambil blok utuh dari ekor, tidak memotong tengah blok', () => {
    const blok = [['a1'], ['b1', 'b2', 'b3'], ['c1'], ['d1']]
    expect(ekorBlok(blok, 3)).toEqual(['b1', 'b2', 'b3', 'c1', 'd1'])
    expect(ekorBlok(blok, 1)).toEqual(['d1'])
    expect(ekorBlok(blok, undefined)).toHaveLength(6)
  })
})

describe('deteksi arsip integrasi', () => {
  it('pola dengan wildcard dan nama persis', () => {
    expect(cocokPola('feat/svm-bengkel-terhubung', 'feat/svm-bengkel-terhubung')).toBe(true)
    expect(cocokPola('feat/svm-x', 'feat/svm-*')).toBe(true)
    expect(cocokPola('feat/lain', 'feat/svm-*')).toBe(false)
    expect(cocokPola('feat/a.b', 'feat/a.b')).toBe(true)
    expect(cocokPola('feat/axb', 'feat/a.b')).toBe(false)
  })
  it('status Qolab batal atau branch berpola ikut terdeteksi', () => {
    const tiket = [
      { key: 'A-1', branch: 'feat/a-1' },
      { key: 'A-2', branch: 'feat/svm-bengkel-terhubung' },
      { key: 'A-3', branch: 'feat/a-3' },
    ]
    const st: Record<string, string> = { 'A-3': 'Cancelled' }
    expect(tiketDiarsipkan(tiket, (k) => st[k] ?? '', ['feat/svm-bengkel-terhubung'])).toEqual([
      'A-2',
      'A-3',
    ])
    expect(tiketDiarsipkan(tiket, () => '', [])).toEqual([])
  })
})

describe('galeri', () => {
  it('chip tiket maksimal 3 lalu +N', () => {
    expect(ringkasChip(['A', 'B']).sisa).toBe(0)
    const r = ringkasChip(['A', 'B', 'C', 'D', 'E'])
    expect(r.tampil).toEqual(['A', 'B', 'C'])
    expect(r.sisa).toBe(2)
  })
  it('alasan placeholder thumbnail', () => {
    expect(alasanTanpaThumb({ valid: false }, undefined)).toBe('Skema tidak valid')
    expect(alasanTanpaThumb({ valid: true }, undefined)).toBe('Belum dijalankan')
    expect(alasanTanpaThumb({ valid: true }, { run_id: 'x/y' })).toBe('Tanpa tangkapan layar')
  })
})

describe('matriks alur modul', () => {
  it('tanda kriteria menurut status bukti', () => {
    expect(tandaKriteria([]).tanda).toBe('—')
    expect(tandaKriteria([{ status: 'lulus' }]).tanda).toBe('✓')
    expect(tandaKriteria([{ status: 'lulus' }, { status: 'gagal' }]).tanda).toBe('×')
    expect(tandaKriteria([{ status: 'tiruan' }]).tanda).toBe('◆')
    expect(tandaKriteria([{ status: 'lulus' }, { status: 'belum' }]).tanda).toBe('○')
  })
})

describe('terminal bersama', () => {
  it('kelas per jenis baris dan warisan baris lanjutan', () => {
    expect(kelasBaris('> halo')).toBe('tm-pengguna')
    expect(kelasBaris('⏺ Bash(ls)')).toBe('tm-alat')
    expect(kelasBaris('⏺ Saya cek')).toBe('tm-balas')
    expect(kelasBaris('✻ mikir')).toBe('tm-pikir')
    expect(kelasBaris('  ⎿  ⚠ gagal')).toContain('tm-peringatan')
    const h = barisTerminalHtml(['⏺ Teks', '  lanjutan', '⏺ Read(/a)'])
    expect(h).toContain('<div class="tm-balas">  lanjutan</div>')
    expect(h).toContain('<b>Read</b>')
  })
})

describe('workspace: pita dan antrean', () => {
  it('disk menipis tanpa layanan mati = kuning, bukan merah', () => {
    const h = pitaKesehatan({
      layanan: [{ nama: 'PG', ok: true, saran: '' }],
      komputer: { disk: { sisaGiB: 12 } },
    })
    expect(h).toContain('ws-pita warn')
    expect(h).not.toContain('ws-pita bad')
  })
  it('antrean memuat kolom tujuan slot', () => {
    const b = butirAntrean(
      [{ key: 'G-1', judul: 'g' }],
      [{ n: 2, antrean: [{ key: 'S-1', judul: 's' }] }],
    )
    expect(b.map((x) => x.tujuan)).toEqual(['Slot 2', null])
  })
})
