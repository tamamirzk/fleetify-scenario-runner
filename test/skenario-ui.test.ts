// @ts-nocheck: fungsi panel JS tak bertipe; data uji berbentuk longgar.
// Galeri, tonton, alur modul: fungsi turunan data murni (peta jalur, matriks, pohon, status chapter).
import { describe, expect, it } from 'vitest'
import { susunMatriks, susunPohon } from '../panel/js/alur-modul.js'
import { cocokChip, hitungChip, saringGaleri } from '../panel/js/galeri.js'
import { buktiKriteria, gabungLangkah, susunPeta, tiketDiLangkah } from '../panel/js/tonton.js'
import { kunciTiket, pilihThumb, ringkasJalan, statusLangkah } from '../src/core/tonton.ts'

const L = (n: number, membuktikan: string[] = [], tiruan = false) => ({ n, membuktikan, tiruan })

describe('peta jalur tiket', () => {
  const langkah = [
    L(1),
    L(2, ['FMS-1#1']),
    L(3),
    L(4, ['FMS-1#2', 'FMS-2#1'], true),
    L(5, ['FMS-1#3']),
  ]
  const peta = susunPeta(langkah, ['FMS-1', 'FMS-9'], { 'FMS-1': { judul: 'Satu' } })

  it('baris per tiket: urutan tiket skenario, lalu tiket yang hanya di membuktikan', () => {
    expect(peta.map((b) => b.key)).toEqual(['FMS-1', 'FMS-9', 'FMS-2'])
    expect(peta[0]?.judul).toBe('Satu')
  })
  it('titik bernomor, garis dari titik pertama ke terakhir, tiruan menandai langkah tiruan', () => {
    const b = peta[0]
    expect([b?.dari, b?.sampai]).toEqual([2, 5])
    expect(b?.sel.map((s) => s.label)).toEqual([null, '1', null, '2', '3'])
    expect(b?.sel.map((s) => [s.kiri, s.kanan])).toEqual([
      [false, false],
      [false, true],
      [true, true],
      [true, true],
      [true, false],
    ])
    expect(b?.sel[3]?.tiruan).toBe(true)
  })
  it('tiket tanpa bukti: tidak ada titik atau garis', () => {
    const b = peta[1]
    expect(b?.dari).toBeNull()
    expect(b?.sel.every((s) => !s.label && !s.kiri && !s.kanan)).toBe(true)
  })
  it('tiketDiLangkah dan buktiKriteria', () => {
    expect(tiketDiLangkah(peta, 4).map((t) => [t.key, t.label])).toEqual([
      ['FMS-1', '2'],
      ['FMS-2', '1'],
    ])
    expect([...buktiKriteria('FMS-1', langkah)]).toEqual([
      [1, [2]],
      [2, [4]],
      [3, [5]],
    ])
  })
})

describe('status chapter dan ringkasan jalan', () => {
  it('statusLangkah: gagal, lulus, tiruan, belum', () => {
    expect(statusLangkah({ status: 'gagal' }, false)).toBe('gagal')
    expect(statusLangkah({ status: 'lulus' }, false)).toBe('lulus')
    expect(statusLangkah({ status: 'lulus' }, true)).toBe('tiruan')
    expect(statusLangkah({ status: 'menunggu' }, true)).toBe('belum')
    expect(statusLangkah(undefined, false)).toBe('belum')
  })
  it('pilihThumb: langkah gagal dulu, lalu screenshot terakhir', () => {
    expect(
      pilihThumb([
        { status: 'lulus', shot: 'a' },
        { status: 'gagal', shot: 'g' },
        { status: 'menunggu', shot: null },
      ]),
    ).toBe('g')
    expect(
      pilihThumb([
        { status: 'lulus', shot: 'a' },
        { status: 'lulus', shot: 'b' },
      ]),
    ).toBe('b')
    expect(pilihThumb([])).toBeNull()
  })
  it('kunciTiket gabung tiket + membuktikan; ringkasJalan tanpa jalan = semua belum', () => {
    const s = {
      tiket: ['FMS-2'],
      langkah: [
        { id: 'a', judul: 'A', aksi: [{ buka: 'x' }], membuktikan: ['FMS-1#1'] },
        { id: 'b', judul: 'B', aksi: [{ buka: 'y' }] },
      ],
    } as never
    expect(kunciTiket(s)).toEqual(['FMS-1', 'FMS-2'])
    const r = ringkasJalan(s, null)
    expect(r.langkah.map((l) => l.status)).toEqual(['belum', 'belum'])
    expect(r.thumb).toBeNull()
    const r2 = ringkasJalan(s, {
      run_id: 'x/1',
      steps: [{ n: 1, status: 'lulus', shot: 's.png' }],
    } as never)
    expect(r2.langkah.map((l) => l.status)).toEqual(['lulus', 'belum'])
    expect(r2.langkah[0]?.membuktikan).toEqual(['FMS-1#1'])
  })
  it('gabungLangkah memadukan kerangka dengan hasil run', () => {
    const g = gabungLangkah({
      langkah: [{ n: 1, title: 'A' }],
      ringkas: { langkah: [{ status: 'tiruan', tiruan: true, shot: 'r.png' }] },
      run: { steps: [{ n: 1, aksi: [{ teks: 'x' }], galat: [{ judul: 'g' }] }] },
    })
    expect(g[0]).toMatchObject({ status: 'tiruan', tiruan: true, shot: 'r.png' })
    expect(g[0]?.galat).toHaveLength(1)
  })
})

describe('saringan galeri', () => {
  const f = (slug: string, status: string, tiruan = 0, task = 'm') => ({
    slug,
    task,
    title: slug,
    tiket: [{ key: 'FMS-7' }],
    valid: true,
    hasil: { status, tiruan },
  })
  const files = [f('a', 'gagal'), f('b', 'lulus', 2), f('c', 'belum'), f('d', 'basi', 0, 'n')]
  it('chip menghitung status dan tiruan lintas status', () => {
    expect(hitungChip(files)).toEqual({
      semua: 4,
      gagal: 1,
      basi: 1,
      tiruan: 1,
      belum: 1,
      lulus: 1,
    })
    expect(cocokChip(files[1], 'tiruan')).toBe(true)
    expect(cocokChip(files[0], 'lulus')).toBe(false)
  })
  it('cari slug/tiket/judul langkah dan batasi modul', () => {
    const jalan = { c: { langkah: [{ judul: 'Kirim Penawaran' }] } }
    expect(saringGaleri(files, { q: 'penawaran', jalan }).map((x) => x.slug)).toEqual(['c'])
    expect(saringGaleri(files, { q: 'fms-7' })).toHaveLength(4)
    expect(saringGaleri(files, { modul: 'n' }).map((x) => x.slug)).toEqual(['d'])
  })
})

describe('pohon alur dan matriks modul', () => {
  const s = (slug: string, alur: unknown, tiket: string[] = []) => ({
    slug,
    valid: true,
    alur,
    tiket: tiket.map((key) => ({ key })),
  })
  const files = [
    s('lepas', null),
    s('cabang-b', { jenis: 'belok', dari: 'lurus', langkah: 5 }),
    s('lurus', { jenis: 'lurus' }, ['FMS-1']),
    s('cabang-a', { jenis: 'belok', dari: 'lurus', langkah: 2 }),
    s('yatim', { jenis: 'belok', dari: 'hilang', langkah: 1 }),
  ]
  it('batang = alur lurus, cabang urut langkah belok, yatim dan tanpa alur = lepas', () => {
    const p = susunPohon(files as never)
    expect(p.batang?.slug).toBe('lurus')
    expect(p.cabang.map((c) => [c.f.slug, c.langkah])).toEqual([
      ['cabang-a', 2],
      ['cabang-b', 5],
    ])
    expect(p.lepas.map((x) => x.slug)).toEqual(['lepas', 'yatim'])
  })
  it('matriks: bukti per kriteria dan cakupan', () => {
    const jalan = {
      lurus: {
        langkah: [
          { n: 1, status: 'lulus', membuktikan: ['FMS-1#1'] },
          { n: 2, status: 'gagal', membuktikan: ['FMS-1#1'] },
        ],
      },
    }
    const info = {
      'FMS-1': {
        ada_kerja: true,
        judul: 'T',
        kriteria: [
          { no: 1, kriteria: 'a' },
          { no: 2, kriteria: 'b' },
        ],
      },
    }
    const m = susunMatriks([files[2]] as never, jalan, info)
    expect(m.baris[0]?.kriteria[0]?.bukti.map((b) => [b.n, b.status])).toEqual([
      [1, 'lulus'],
      [2, 'gagal'],
    ])
    expect(m.baris[0]?.kriteria[1]?.bukti).toEqual([])
    expect(m.cakupan).toEqual({ berbukti: 1, total: 2 })
  })
})
