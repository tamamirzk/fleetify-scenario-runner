import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  barisTerminal,
  biaya,
  type Harga,
  kunciModel,
  lokasiTranskrip,
  type Pesan,
  pakaiToken,
  potongPesan,
  rentangHari,
  rentangTahap,
} from '../src/core/transkrip.ts'

const HARGA: Harga = {
  'opus-5-5': { input: 4, output: 20, cacheBaca: 0.2 },
  'sonnet-5-5': { input: 2, output: 10, cacheBaca: 0.1 },
}

const asisten = (id: string, model: string, ts: string, u: number[], isi: unknown[] = []) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: ts,
    message: {
      id,
      model,
      content: isi,
      usage: {
        input_tokens: u[0],
        cache_creation_input_tokens: u[1],
        cache_read_input_tokens: u[2],
        output_tokens: u[3],
      },
    },
  })

function tulis(baris: string[]) {
  const d = mkdtempSync(path.join(os.tmpdir(), 'transkrip-'))
  const f = path.join(d, 'a.jsonl')
  writeFileSync(f, `${baris.join('\n')}\n`)
  return f
}

describe('pakaiToken', () => {
  it('menjumlah per model dan menghitung message.id sekali per berkas', () => {
    const f = tulis([
      asisten('m1', 'claude-opus-5-5', '2026-12-01T01:00:00Z', [1, 10, 100, 5]),
      asisten('m1', 'claude-opus-5-5', '2026-12-01T01:00:01Z', [1, 10, 100, 5]),
      asisten('m2', 'claude-sonnet-5-5', '2026-12-01T02:00:00Z', [2, 0, 0, 3]),
      'bukan json "usage"',
    ])
    const p = pakaiToken([f])
    expect(p['claude-opus-5-5']).toEqual({ in: 1, cacheTulis: 10, cacheBaca: 100, out: 5 })
    expect(p['claude-sonnet-5-5']).toEqual({ in: 2, cacheTulis: 0, cacheBaca: 0, out: 3 })
    // berkas lain boleh menghitung id yang sama lagi
    expect(pakaiToken([f, f])['claude-opus-5-5']?.out).toBe(10)
  })

  it('memotong per rentang waktu [dari, sampai)', () => {
    const f = tulis([
      asisten('m1', 'claude-opus-5-5', '2026-12-01T01:00:00Z', [1, 0, 0, 1]),
      asisten('m2', 'claude-opus-5-5', '2026-12-01T02:00:00Z', [1, 0, 0, 1]),
    ])
    const p = pakaiToken([f], {
      dari: Date.parse('2026-12-01T02:00:00Z'),
      sampai: Date.parse('2026-12-01T03:00:00Z'),
    })
    expect(p['claude-opus-5-5']?.in).toBe(1)
  })
})

describe('biaya', () => {
  it('cache tulis = 2x input; model tak dikenal 0 dan dilaporkan', () => {
    const b = biaya(
      {
        'claude-opus-5-5-20261101': {
          in: 1_000_000,
          cacheTulis: 1_000_000,
          cacheBaca: 1_000_000,
          out: 1_000_000,
        },
        'claude-aneh-9': { in: 5, cacheTulis: 0, cacheBaca: 0, out: 5 },
      },
      HARGA,
    )
    expect(b.usd).toBeCloseTo(4 + 8 + 0.2 + 20)
    expect(b.tidakDikenal).toEqual(['claude-aneh-9'])
    expect(kunciModel('claude-opus-5-5-20261101')).toBe('opus-5-5')
  })
})

describe('per tahap', () => {
  const pesan = (ts: string, out: number): Pesan => ({
    waktu: Date.parse(ts),
    model: 'm',
    usage: { in: 0, cacheTulis: 0, cacheBaca: 0, out },
  })
  it('memotong per rentang riwayat dan menggabung tahap yang berulang', () => {
    const riwayat = [
      { at: '2026-12-01T01:00:00Z', tahap: 'diambil' as const },
      { at: '2026-12-01T02:00:00Z', tahap: 'dikerjakan' as const },
      { at: '2026-12-01T03:00:00Z', tahap: 'diverifikasi' as const },
      { at: '2026-12-01T04:00:00Z', tahap: 'dikerjakan' as const },
    ]
    const r = potongPesan(
      'X-1',
      [
        pesan('2026-12-01T00:30:00Z', 1),
        pesan('2026-12-01T01:30:00Z', 2),
        pesan('2026-12-01T02:30:00Z', 4),
        pesan('2026-12-01T03:30:00Z', 8),
        pesan('2026-12-01T05:00:00Z', 16),
      ],
      riwayat,
    )
    expect(r.potong).toBe('tahap')
    const per = Object.fromEntries(r.bagian.map((b) => [b.label, b.pakai.m?.out]))
    expect(per).toEqual({
      'sebelum tiket diambil': 1,
      diambil: 2,
      dikerjakan: 20,
      diverifikasi: 8,
    })
  })

  it('riwayat tak andal -> per hari dengan catatan', () => {
    expect(rentangTahap([{ at: '2026-12-01T01:00:00Z', tahap: 'diambil' }])).toBeNull()
    const r = potongPesan(
      'X-1',
      [pesan('2026-12-01T05:00:00', 1), pesan('2026-12-02T05:00:00', 2)],
      [],
    )
    expect(r.potong).toBe('hari')
    expect(r.catatan).toBeTruthy()
    expect(r.bagian.map((b) => b.label)).toEqual(['2026-12-01', '2026-12-02'])
  })

  it('rentangHari inklusif di hari akhir', () => {
    const r = rentangHari('2026-12-01', '2026-12-04')
    expect(r.sampai - r.dari).toBeGreaterThanOrEqual(4 * 23 * 3_600_000)
    expect(() => rentangHari('x', 'y')).toThrow()
  })
})

describe('lokasiTranskrip', () => {
  it('menemukan utama dan subagent', () => {
    const base = mkdtempSync(path.join(os.tmpdir(), 'claude-'))
    const id = '11111111-2222-3333-4444-555555555555'
    mkdirSync(path.join(base, 'proj', id, 'subagents'), { recursive: true })
    writeFileSync(path.join(base, 'proj', `${id}.jsonl`), '')
    writeFileSync(path.join(base, 'proj', id, 'subagents', 'agent-a.jsonl'), '')
    process.env.RUNNER_CLAUDE_DIR = base
    const l = lokasiTranskrip(id)
    expect(l?.utama.endsWith(`${id}.jsonl`)).toBe(true)
    expect(l?.subagent).toHaveLength(1)
    expect(lokasiTranskrip('tidak-ada')).toBeNull()
    process.env.RUNNER_CLAUDE_DIR = undefined
  })
})

describe('barisTerminal', () => {
  it('merender ala Claude Code dan memotong N baris terakhir', () => {
    const user = (content: unknown, extra = {}) =>
      JSON.stringify({ type: 'user', message: { content }, ...extra })
    const f = tulis([
      user('halo dunia'),
      user('<system-reminder>x</system-reminder>'),
      user('meta', { isMeta: true }),
      asisten(
        'a1',
        'claude-opus-5-5',
        '2026-12-01T01:00:00Z',
        [1, 1, 1, 1],
        [
          { type: 'thinking', thinking: '' },
          { type: 'text', text: 'Saya cek dulu.' },
          { type: 'tool_use', name: 'Bash', input: { command: 'ls -la\nsecond' } },
          { type: 'tool_use', name: 'Read', input: { file_path: '/a/b.ts' } },
          { type: 'tool_use', name: 'Edit', input: { file_path: '/a/c.ts' } },
        ],
      ),
      user([
        {
          type: 'tool_result',
          tool_use_id: 't',
          content: `baris satu\nbaris dua ${'x'.repeat(400)}`,
        },
      ]),
    ])
    const semua = barisTerminal(f)
    expect(semua).toEqual([
      '> halo dunia',
      '⏺ Saya cek dulu.',
      '⏺ Bash(ls -la)',
      '⏺ Read(/a/b.ts)',
      '⏺ Update(/a/c.ts)',
      '  ⎿  baris satu',
    ])
    expect(barisTerminal(f, { batas: 2 })).toEqual(['⏺ Update(/a/c.ts)', '  ⎿  baris satu'])
    expect(barisTerminal(tulis([user('x'.repeat(500))]))[0]?.length).toBeLessThanOrEqual(163)
  })
})
