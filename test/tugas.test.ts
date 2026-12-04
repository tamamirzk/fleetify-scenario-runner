// Tugas saya dari Qolab: pemetaan kolom dan tugas, Papan/Daftar, saringan, dan config QOLAB_*.
import { describe, expect, it } from 'vitest'
import {
  barisTugas,
  halamanTugas,
  ikonPrioritas,
  ikonStatus,
  kartuTugas,
  kolomStatus,
  saringTugas,
} from '../panel/js/tugas.js'
import { loadConfig } from '../src/core/config.ts'
import { idSaya, petakanTugas, urutKolom } from '../src/core/qolab.ts'

const kolom = [
  { id: 'k-done', name: 'Done', color: '#46A758', position: 7000, is_done: true },
  { id: 'k-back', name: 'Backlog', color: '#60646C', position: 1000, is_done: false },
  { id: 'k-todo', name: 'Todo', color: '#60646C', position: 2000, is_done: false },
  { id: 'k-ip', name: 'In Progress', color: '#F59E0B', position: 3000, is_done: false },
  { id: 'k-cc', name: 'Code Complete', color: '#8ed1fc', position: 5000, is_done: false },
  {
    id: 'k-rs',
    name: 'Ready in Staging and for Testing',
    color: '#0693e3',
    position: 6000,
    is_done: true,
  },
  { id: 'k-x', name: 'Cancelled', color: '#f41045', position: 8000, is_done: true },
]
const status = urutKolom(kolom)
const saya = { id: 'saya', display_name: 'Tams' }
const tugas = (n: number, o: Record<string, unknown> = {}) => ({
  id: `t-${n}`,
  key: `FMS-${n}`,
  title: `Tugas ${n}`,
  priority: 'NORMAL',
  column_id: 'k-ip',
  assignees: [saya],
  labels: [],
  due_date: null,
  created_at: '2026-11-01T00:00:00Z',
  completed_at: null,
  ...o,
})
const peta = (t: Record<string, unknown>[]) =>
  petakanTugas(t, { meId: 'saya', status, urlTugas: (id) => `https://q/board/b?task=${id}` })

describe('urutKolom', () => {
  it('urut posisi; grup diturunkan dari nama dan is_done; Done dan Cancelled selesai', () => {
    expect(status.map((s) => [s.nama, s.grup, s.selesai])).toEqual([
      ['Backlog', 'backlog', false],
      ['Todo', 'unstarted', false],
      ['In Progress', 'started', false],
      ['Code Complete', 'started', false],
      ['Ready in Staging and for Testing', 'completed', false],
      ['Done', 'completed', true],
      ['Cancelled', 'cancelled', true],
    ])
    expect(urutKolom(kolom, ['Done', 'Ready in Staging and for Testing'])[4]?.selesai).toBe(true)
  })
})

describe('petakanTugas', () => {
  it('hanya milik saya; status dari kolom; prioritas, label, tautan', () => {
    const hasil = peta([
      tugas(1, { priority: 'URGENT', labels: [{ name: 'BUG', color: '#f00' }] }),
      tugas(2, { assignees: [{ id: 'lain' }] }),
      tugas(3, { column_id: 'k-done' }),
    ])
    expect(hasil.map((t) => t.key)).toEqual(['FMS-1', 'FMS-3'])
    expect(hasil[0]).toMatchObject({
      status: 'In Progress',
      grup: 'started',
      prioritas: 'urgent',
      label: [{ nama: 'BUG', warna: '#f00' }],
      url: 'https://q/board/b?task=t-1',
      selesai: false,
    })
    expect(hasil[1]).toMatchObject({ status: 'Done', selesai: true })
  })

  it('urut: kolom papan, lalu prioritas, lalu nomor', () => {
    const hasil = peta([
      tugas(5, { column_id: 'k-todo', priority: 'LOW' }),
      tugas(4, { column_id: 'k-todo', priority: 'HIGH' }),
      tugas(2, { column_id: 'k-back' }),
      tugas(9, { column_id: 'k-ip' }),
    ])
    expect(hasil.map((t) => t.key)).toEqual(['FMS-2', 'FMS-4', 'FMS-5', 'FMS-9'])
  })

  it('idSaya: assignee yang ada di semua tugas "assigned to me"', () => {
    expect(
      idSaya([{ assignees: [{ id: 'a' }, { id: 'saya' }] }, { assignees: [{ id: 'saya' }] }]),
    ).toBe('saya')
    expect(idSaya([])).toBeNull()
  })
})

describe('halaman Tugas saya', () => {
  const status = [
    { id: 'td', nama: 'Todo', grup: 'unstarted', warna: '#60646C', selesai: false },
    { id: 'ip', nama: 'In Progress', grup: 'started', warna: '#F59E0B', selesai: false },
    { id: 'dn', nama: 'Done', grup: 'completed', warna: '#46A758', selesai: true },
  ]
  const tugas = [
    {
      key: 'FMS-87',
      judul: 'Lewati pemeriksaan',
      status: 'In Progress',
      grup: 'started',
      prioritas: 'high',
      label: [{ nama: 'BUG', warna: '#eb144c' }],
      tenggat: null,
      url: 'u1',
      selesai: false,
      skenario: [{ slug: 'tiket-order', judul: 'Tiket sampai Order', alur: { jenis: 'belok' } }],
    },
    {
      key: 'FMS-90',
      judul: 'Nomor PO',
      status: 'Todo',
      grup: 'unstarted',
      prioritas: 'none',
      label: [],
      tenggat: '2026-11-20',
      url: 'u2',
      selesai: false,
      skenario: [],
    },
    {
      key: 'FMS-12',
      judul: 'Sudah selesai',
      status: 'Done',
      grup: 'completed',
      prioritas: 'low',
      label: [],
      tenggat: null,
      url: 'u3',
      selesai: true,
      skenario: [],
    },
  ]

  it('saringan: Done disembunyikan bawaan; punya / belum ada skenario', () => {
    const k = (o: object) => saringTugas(tugas, o).map((t: { key: string }) => t.key)
    expect(k({})).toEqual(['FMS-87', 'FMS-90'])
    expect(k({ selesai: true })).toEqual(['FMS-87', 'FMS-90', 'FMS-12'])
    expect(k({ skenario: 'ada' })).toEqual(['FMS-87'])
    expect(k({ skenario: 'belum', selesai: true })).toEqual(['FMS-90', 'FMS-12'])
  })

  it('kolom mengikuti urutan status Qolab; kolom selesai hanya saat diminta; kolom kosong tetap ada', () => {
    const nama = (o: object, t = tugas) =>
      kolomStatus(status, t, o).map((x: { status: { nama: string } }) => x.status.nama)
    expect(nama({})).toEqual(['Todo', 'In Progress'])
    expect(nama({ selesai: true })).toEqual(['Todo', 'In Progress', 'Done'])
    expect(kolomStatus(status, [tugas[0]], {})[0]?.tugas).toEqual([])
  })

  it('kartu dan baris: kunci ke Qolab, prioritas, label, skenario atau penanda belum ada', () => {
    expect(kartuTugas(tugas[0])).toContain('href="u1"')
    expect(kartuTugas(tugas[0])).toContain('#/ringkasan/tiket-order')
    expect(kartuTugas(tugas[0])).toContain('BUG')
    expect(kartuTugas(tugas[1])).toContain('Belum ada skenario')
    expect(barisTugas(tugas[1])).toContain('tg-tenggat')
    expect(ikonPrioritas('high')).toContain('Prioritas: Tinggi')
    expect(ikonPrioritas('urgent')).toContain('pr-urgent')
  })

  it('warna dari Qolab hanya dipakai bila hex', () => {
    expect(ikonStatus({ grup: 'started', warna: '#F59E0B' })).toContain('color:#F59E0B')
    expect(ikonStatus({ grup: 'started', warna: 'red;background:url(x)' })).not.toContain('style')
  })

  it('Papan atau Daftar; belum dikonfigurasi; galat; statistik hanya tugas terbuka', () => {
    expect(halamanTugas({ dikonfigurasi: false })).toContain('QOLAB_API_KEY')
    expect(halamanTugas(null, { galat: 'Qolab menolak API key (401)' })).toContain(
      'Qolab menolak API key',
    )
    const data = { dikonfigurasi: true, project: 'Fleetify v2', saya: 'Tams', status, tugas }
    const papan = halamanTugas(data)
    expect(papan).toContain('tg-papan')
    expect(papan).toContain('<div class="n">2</div><div class="l">Tugas terbuka</div>')
    expect(halamanTugas(data, { tampilan: 'daftar' })).toContain('tg-list')
    // Kolom tanpa tugas diciutkan; tugas tetap di kolomnya.
    const p2 = halamanTugas({ ...data, tugas: [tugas[0]] })
    expect(p2).toContain(
      'tg-kolom tg-kolom-ciut" role="listitem" data-tg-status="Todo" aria-label="Todo, kosong"',
    )
    expect(p2).toContain('data-tg-status="In Progress" aria-label="In Progress, 1 tugas"')
    expect(halamanTugas(data, { saring: { skenario: 'belum' } })).toContain(
      'aria-pressed="true">Belum ada skenario',
    )
  })
})

describe('config Qolab', () => {
  it('alamat web diturunkan dari alamat API; board bawaan FMS', () => {
    const c = loadConfig({ QOLAB_URL: 'https://api.forest-hub.id/', QOLAB_API_KEY: 'x' })
    expect(c.qolab).toEqual({
      apiKey: 'x',
      url: 'https://api.forest-hub.id',
      webUrl: 'https://forest-hub.id',
      board: 'FMS',
      statusSelesai: ['Done'],
    })
    expect(loadConfig({}).qolab.apiKey).toBeNull()
  })
})
