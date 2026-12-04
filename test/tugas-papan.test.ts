// Tugas saya: pindah status via drag (klien Qolab tiruan), kerja lokal di papan, sprint.
import { describe, expect, it, vi } from 'vitest'
import {
  barSprint,
  dalamSprint,
  halamanTugas,
  kartuTugas,
  kolomUntukTahap,
  mingguBerjalan,
  saringTugas,
} from '../panel/js/tugas.js'
import { pindahStatusKunci } from '../src/core/qolab.ts'
import { ringkasBiayaSprint } from '../src/core/transkrip.ts'

const status = [
  { id: 'b', nama: 'Backlog', grup: 'backlog', warna: '', selesai: false },
  { id: 't', nama: 'Todo', grup: 'unstarted', warna: '', selesai: false },
  { id: 'p', nama: 'In Progress', grup: 'started', warna: '', selesai: false },
  { id: 'c', nama: 'Code Complete', grup: 'started', warna: '', selesai: false },
  { id: 'd', nama: 'Done', grup: 'completed', warna: '', selesai: true },
]
const tugas = (key: string, o: Record<string, unknown> = {}) => ({
  key,
  judul: `J ${key}`,
  status: 'Todo',
  statusId: 't',
  grup: 'unstarted',
  prioritas: 'none',
  label: [],
  tenggat: null,
  diubah: null,
  url: `https://q/${key}`,
  selesai: false,
  skenario: [],
  kerja: null,
  ...o,
})

describe('pindahStatusKunci (klien Qolab tiruan)', () => {
  const klien = () => ({
    ambilTiket: vi.fn(async (key: string) => ({
      id: `id-${key}`,
      projectId: 'brd',
      status: 'Todo',
    })),
    pindahStatusTiket: vi.fn(async (_t: unknown, nama: string) => nama),
  })
  it('memanggil pindah status sekali dengan id dan nama kolom tujuan', async () => {
    const k = klien()
    const r = await pindahStatusKunci('FMS-9', 'In Progress', k)
    expect(r).toEqual({ key: 'FMS-9', status: 'In Progress', berubah: true })
    expect(k.pindahStatusTiket).toHaveBeenCalledTimes(1)
    expect(k.pindahStatusTiket).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'id-FMS-9', projectId: 'brd' }),
      'In Progress',
    )
  })
  it('status sama tidak menulis ke Qolab', async () => {
    const k = klien()
    const r = await pindahStatusKunci('FMS-9', 'todo', k)
    expect(r.berubah).toBe(false)
    expect(k.pindahStatusTiket).not.toHaveBeenCalled()
  })
  it('galat Qolab diteruskan', async () => {
    const k = klien()
    k.pindahStatusTiket.mockRejectedValueOnce(new Error('Qolab 500'))
    await expect(pindahStatusKunci('FMS-9', 'X', k)).rejects.toThrow('Qolab 500')
  })
})

describe('papan: drag dan kerja lokal', () => {
  it('kartu Qolab bisa diseret, kolom jadi sasaran jatuh, kartu lokal tidak', () => {
    expect(kartuTugas(tugas('FMS-1'))).toContain('draggable="true"')
    const h = halamanTugas(
      {
        dikonfigurasi: true,
        status,
        tugas: [tugas('FMS-1')],
        lokal: [{ key: 'BUG-1', judul: 'b', tahap: 'dikerjakan', slot: null }],
      },
      { saring: { selesai: false } },
    )
    expect(h).toContain('data-tg-status="In Progress"')
    expect(h).toContain('tg-lokal-kartu')
    expect(h).toContain('>lokal<')
    expect(h.match(/draggable="true"/g)).toHaveLength(1)
  })
  it('kerja lokal masuk kolom menurut tahap', () => {
    expect(kolomUntukTahap('diambil', status)).toBe('Todo')
    expect(kolomUntukTahap('dikerjakan', status)).toBe('In Progress')
    expect(kolomUntukTahap('diverifikasi', status)).toBe('Code Complete')
    expect(kolomUntukTahap('selesai', status)).toBe('Done')
  })
  it('laci detail muncul untuk tiket yang sudah diambil', () => {
    const t = tugas('FMS-1', { kerja: { tahap: 'dikerjakan' } })
    const h = halamanTugas(
      { dikonfigurasi: true, status, tugas: [t] },
      { laci: { key: 'FMS-1', memuat: true } },
    )
    expect(h).toContain('id="tg-laci"')
  })
})

describe('sprint', () => {
  it('minggu berjalan Senin–Minggu', () => {
    expect(mingguBerjalan(new Date(2026, 11, 4))).toEqual({
      dari: '2026-11-30',
      sampai: '2026-12-06',
    })
    expect(mingguBerjalan(new Date(2026, 11, 6))).toEqual({
      dari: '2026-11-30',
      sampai: '2026-12-06',
    })
  })
  it('menyaring berdasarkan jejak di rentang', () => {
    const sp = { dari: '2026-12-01', sampai: '2026-12-04' }
    const a = tugas('FMS-1', { diubah: '2026-12-02T10:00:00' })
    const b = tugas('FMS-2', { diubah: '2026-11-01T10:00:00' })
    const c = tugas('FMS-3')
    expect(saringTugas([a, b, c], { sprint: sp }).map((t) => t.key)).toEqual(['FMS-1'])
    expect(
      saringTugas([a, b, c], { sprint: sp, berbiaya: new Set(['FMS-3']) }).map((t) => t.key),
    ).toEqual(['FMS-1', 'FMS-3'])
    expect(dalamSprint(b, null)).toBe(true)
  })
  it('ringkasan biaya: total dan tiket termahal dulu', () => {
    const harga = { 'opus-5-5': { input: 4, output: 20, cacheBaca: 0.4 } } as never
    const pakai = (out: number) => ({
      'claude-opus-5-5': { in: 0, cacheTulis: 0, cacheBaca: 0, out },
    })
    const r = ringkasBiayaSprint(
      {
        dari: 'a',
        sampai: 'b',
        tiket: [
          { key: 'A', pakai: pakai(1e6) },
          { key: 'B', pakai: pakai(3e6) },
        ],
        tanpaSesi: ['C'],
        total: pakai(4e6),
      },
      harga,
    )
    expect(r.totalUsd).toBeCloseTo(80)
    expect(r.tiket.map((t) => t.key)).toEqual(['B', 'A'])
    const h = barSprint({ dari: '2026-12-01', sampai: '2026-12-04' }, r)
    expect(h).toContain('$80.00')
    expect(h).toContain('#/kerja/B')
  })
})
