// Galat v2: potong isi, saring noise, bentuk galat, pemasangan ke jendela, dan teks untuk chat.
import { EventEmitter } from 'node:events'
import type { Page, Request, Response } from 'playwright'
import { describe, expect, it } from 'vitest'
import {
  BATAS_ISI,
  galatApi,
  galatConsole,
  galatPageError,
  potongIsi,
  teksGalatUntukChat,
} from '../src/core/galat-v2.ts'
import { PencatatRequest } from '../src/core/requests.ts'
import type { GalatV2, RunResult } from '../src/core/run-types.ts'

const ID = '123e4567-e89b-12d3-a456-426614174000'

describe('galat v2: bagian murni', () => {
  it('memotong isi di atas 4 KB dan memberi penanda', () => {
    const s = potongIsi('x'.repeat(BATAS_ISI + 10))
    expect(s.startsWith('x'.repeat(BATAS_ISI))).toBe(true)
    expect(s).toContain('terpotong')
    expect(potongIsi('pendek')).toBe('pendek')
  })

  it('galat API: semua method, anonim UUID, status < 400 tidak dicatat', () => {
    const g = galatApi({ method: 'get', path: `/wo/${ID}`, status: 404, isi: '{"e":1}' })
    expect(g).toMatchObject({ sumber: 'api', method: 'GET', path: '/wo/{id}', status: 404 })
    expect(g?.judul).toBe('GET /wo/{id} → 404')
    expect(galatApi({ method: 'GET', path: '/x', status: 200, isi: '' })).toBeNull()
  })

  it('console dan pageerror: noise diabaikan', () => {
    expect(galatConsole('Download the React DevTools for a better experience')).toBeNull()
    expect(galatConsole('GET /favicon.ico 404')).toBeNull()
    expect(galatConsole('Boom\nbaris dua')?.judul).toBe('Boom')
    expect(
      galatPageError({ message: 'TypeError: x', stack: 'TypeError: x\n at a' })?.isi,
    ).toContain('at a')
    expect(galatPageError({ message: 'ResizeObserver loop limit exceeded' })).toBeNull()
  })
})

const req = (method: string, url: string) =>
  ({
    method: () => method,
    url: () => url,
    timing: () => ({ responseEnd: 5 }),
  }) as unknown as Request
const res = (r: Request, status: number, teks: string) =>
  ({
    request: () => r,
    url: () => r.url(),
    status: () => status,
    text: async () => teks,
  }) as unknown as Response

describe('pencatat: galat dari jendela dan klien API', () => {
  it('GET 500 di jendela tercatat dengan isinya di langkah aktif; console/pageerror ikut', async () => {
    const page = new EventEmitter()
    const got: [number | null, GalatV2][] = []
    const p = new PencatatRequest(
      () => {},
      (n, g) => got.push([n, g]),
    )
    p.pasangBrowser(page as unknown as Page)
    p.aktif(3)
    page.emit('response', res(req('GET', `http://l/api/v1/wo/${ID}`), 500, '{"msg":"rusak"}'))
    page.emit('console', {
      type: () => 'error',
      text: () => 'Uncaught oops',
      location: () => ({ url: 'http://l/assets/app.js' }),
    })
    // console 'Failed to load resource' dari URL API tidak digandakan
    page.emit('console', {
      type: () => 'error',
      text: () => 'Failed to load resource: 500',
      location: () => ({ url: 'http://l/api/v1/wo' }),
    })
    page.emit('console', { type: () => 'log', text: () => 'info', location: () => ({ url: '' }) })
    page.emit('pageerror', new Error('kaboom'))
    await p.tungguTulis(100)
    expect(got.map(([n, g]) => [n, g.sumber])).toEqual(
      [
        [3, 'console'],
        [3, 'pageerror'],
        [3, 'api'],
      ].sort(() => 0) as never,
    )
    const api = got.find(([, g]) => g.sumber === 'api')?.[1]
    expect(api).toMatchObject({ path: '/wo/{id}', status: 500, isi: '{"msg":"rusak"}' })
  })

  it('klien API: status >= 400 dengan body masuk galat; langkah 0 = siapkan', () => {
    const got: [number | null, GalatV2][] = []
    const p = new PencatatRequest(
      () => {},
      (n, g) => got.push([n, g]),
    )
    p.aktif(0)
    p.dariApi({
      method: 'POST',
      url: 'http://l/api/v1/wo',
      status: 400,
      durasiMs: 3,
      body: { a: 1 },
    })
    p.dariApi({ method: 'GET', url: 'http://l/api/v1/wo', status: 200, durasiMs: 3, body: {} })
    expect(got).toHaveLength(1)
    expect(got[0]?.[0]).toBe(0)
    expect(got[0]?.[1].isi).toBe('{"a":1}')
  })
})

describe('teksGalatUntukChat', () => {
  const g = (judul: string): GalatV2 => ({ sumber: 'api', waktu: 't', judul, isi: '{"x":1}' })
  const run = {
    run_id: 'r1',
    scenario: 'sk-a',
    title: 'Skenario A',
    status: 'gagal',
    error: 'Siapkan gagal',
    last_shot: '2-gagal.png',
    trace: 'trace.zip',
    galat: [g('POST /a → 400')],
    steps: [
      { n: 1, title: 'Satu', shot: '1-a.png', galat: [g('GET /b → 500')] },
      { n: 2, title: 'Dua', shot: '2-b.png' },
    ],
  } as unknown as RunResult

  it('semua galat + screenshot + trace', () => {
    const t = teksGalatUntukChat(run)
    expect(t).toContain('Skenario A')
    expect(t).toContain('POST /a → 400')
    expect(t).toContain('GET /b → 500')
    expect(t).toContain('runs/r1/2-gagal.png')
    expect(t).toContain('runs/r1/trace.zip')
  })

  it('satu langkah saja memakai screenshot langkah itu', () => {
    const t = teksGalatUntukChat(run, 1)
    expect(t).toContain('GET /b → 500')
    expect(t).not.toContain('POST /a → 400')
    expect(t).toContain('runs/r1/1-a.png')
    expect(teksGalatUntukChat(run, 2)).toContain('Tidak ada galat v2')
  })
})
