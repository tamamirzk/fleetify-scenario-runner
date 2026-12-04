// Tabel kriteria → bukti (src/core/kerja-bukti.ts) dan bagian baru halaman Kerja (terminal, bukti, biaya).
import { describe, expect, it } from 'vitest'
import {
  bagianTiket,
  barisTerminalHtml,
  chipBiaya,
  kartuBiayaTahap,
  statusKerja,
  tabelBukti,
} from '../panel/js/kerja.js'
import { buktiKriteria, type SumberSkenario } from '../src/core/kerja-bukti.ts'
import type { Skenario } from '../src/core/skema.ts'

const sken = (membuktikan: string[][]): Skenario =>
  ({
    tiket: ['FMS-9'],
    langkah: membuktikan.map((m, i) => ({
      id: `l${i}`,
      judul: `Langkah ${i + 1}`,
      aksi: [{ klik: 'x' }],
      ...(m.length ? { membuktikan: m } : {}),
    })),
  }) as unknown as Skenario
const k = (verifikasi: { kriteria: string; hasil: string; bukti?: string }[]) =>
  ({ key: 'FMS-9', verifikasi }) as never

describe('kriteria → bukti', () => {
  const ver = [
    { kriteria: 'A', hasil: 'lulus', bukti: 'ok' },
    { kriteria: 'B', hasil: 'lulus', bukti: 'Tidak dibuat: ditunda' },
    { kriteria: 'C', hasil: 'belum' },
    { kriteria: 'D', hasil: 'lulus', bukti: 'x' },
  ]
  const sumber: SumberSkenario[] = [
    {
      slug: 's1',
      skenario: sken([['FMS-9#1'], ['FMS-9#4'], []]),
      langkah: ['lulus', 'gagal', 'lulus'],
    },
  ]
  it('status gabungan: lulus, tidak dibuat, tanpa bukti, gagal', () => {
    const b = buktiKriteria(k(ver), sumber)
    expect(b.map((x) => x.status)).toEqual(['lulus', 'tidak-dibuat', 'tanpa-bukti', 'gagal'])
    expect(b[0]?.skenario).toEqual([{ slug: 's1', n: 1, judul: 'Langkah 1', status: 'lulus' }])
    expect(b[3]?.skenario[0]?.status).toBe('gagal')
  })
  it('skenario belum diputar: kriteria tetap menurut verifikasi, langkah ○', () => {
    const b = buktiKriteria(k(ver), [{ ...sumber[0], langkah: null } as SumberSkenario])
    expect(b[0]?.skenario[0]?.status).toBe('belum')
    expect(b[0]?.status).toBe('lulus')
  })
  it('tabel HTML memuat simbol dan tautan skenario', () => {
    const d = { kerja: k(ver), bukti: buktiKriteria(k(ver), sumber) }
    const h = tabelBukti(d)
    for (const x of ['✓ lulus', '⊘ tidak dibuat', '— tanpa bukti', '✗ gagal', 'href="#/s1"'])
      expect(h).toContain(x)
  })
})

describe('bagian baru halaman Kerja', () => {
  it('terminal: > pengguna, ⏺ alat, ⏺ teks, ⎿ hasil', () => {
    const h = barisTerminalHtml([
      '> /kerjakan X',
      '⏺ Bash(ls)',
      '  ⎿  ok',
      '⏺ Selesai <b>',
      '  lanjutan',
    ])
    // Halaman Kerja memakai penampil terminal bersama (panel/js/terminal.js, kelas tm-*).
    expect(h).toContain('tm-pengguna')
    expect(h).toContain('tm-alat')
    expect(h).toContain('Bash')
    expect(h).toContain('tm-hasil')
    expect(h).toContain('⏺ Selesai &lt;b&gt;')
  })
  it('bagian tiket.md diambil per judul tebal', () => {
    const md = '**Problem Statement / Background:**\nA\n\n**Objective:**\nB\n\n**Scope:**\nC'
    expect(bagianTiket(md, 'Problem')).toBe('A')
    expect(bagianTiket(md, 'Objective')).toBe('B')
  })
  it('status kerja dari sesi dan tahap', () => {
    const d = (kerja: object, butuh = null) => ({ kerja: { tahap: 'dikerjakan', ...kerja }, butuh })
    expect(statusKerja(d({ sesi: { status: 'bekerja', fase: 'kerjakan', at: '' } })).judul).toBe(
      'AI bekerja',
    )
    expect(statusKerja(d({ sesi: { status: 'menunggu', pesan: 'tanya' } })).judul).toBe(
      'Menunggu kamu',
    )
    expect(statusKerja(d({ tahap: 'selesai' })).judul).toBe('Selesai')
    expect(statusKerja(d({}, { alasan: 'Review' } as never)).kelas).toBe('menunggu')
  })
  it('biaya: chip bar dan tabel per tahap', () => {
    const b = {
      ada: true,
      potong: 'tahap',
      total: { token: 4_820_000, usd: 3.5 },
      bagian: [
        { label: 'Dikerjakan', token: 4_000_000, usd: 3 },
        { label: 'Selesai', token: 820_000, usd: 0.5 },
      ],
      tidakDikenal: [],
    }
    expect(chipBiaya(b)).toContain('4,82 jt token · ≈ $3.50')
    expect(chipBiaya({ ...b, model: 'claude-opus-5-5' })).toContain('Opus 5.5 · 4,82 jt token')
    expect(chipBiaya({ ada: false })).toContain('Biaya –')
    expect(chipBiaya(null)).toBe('')
    const h = kartuBiayaTahap(b)
    expect(h).toContain('Dikerjakan')
    expect(h).toContain('$0.50')
  })
})
