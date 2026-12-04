import { describe, expect, it } from 'vitest'
import {
  halamanWorkspace,
  kelasBaris,
  kolomSlot,
  labelSlot,
  monitorPerangkat,
  pathGaris,
  pitaKesehatan,
  slotPonsel,
  stripAntrean,
  stripIntegrasi,
  tabSlot,
  titikGrafik,
} from '../panel/js/workspace.js'
import type { Kerja } from '../src/core/kerja.ts'
import { bersihkanAntrean, susunKolomSlot } from '../src/core/kolom-slot.ts'
import { Cincin, parseCpuTop, parseDf, parseSwap, parseVmStat } from '../src/core/monitor.ts'

describe('monitor: parser keluaran macOS', () => {
  it('vm_stat: terpakai = anonim + wired + terkompresi', () => {
    const teks = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                               10000.
Anonymous pages:                         100000.
File-backed pages:                        50000.
Pages wired down:                         20000.
Pages occupied by compressor:             30000.
`
    const m = parseVmStat(teks)
    expect(m?.terpakaiBytes).toBe(150000 * 16384)
    expect(m?.wiredBytes).toBe(20000 * 16384)
    expect(m?.fileBytes).toBe(50000 * 16384)
    expect(parseVmStat('bukan vm_stat')).toBeNull()
  })

  it('df -k: total = terpakai + tersedia, nama volume berspasi aman', () => {
    const teks = `Filesystem   1024-blocks      Used Available Capacity iused ifree %iused  Mounted on
/dev/disk3s5   239362496 200000000  30000000    87% 1000 2000 1%   /System/Volumes/Data`
    const d = parseDf(teks)
    expect(d?.sisaGiB).toBeCloseTo(30000000 / 1024 ** 2, 5)
    expect(d?.totalGiB).toBeCloseTo(230000000 / 1024 ** 2, 5)
    expect(parseDf('kosong')).toBeNull()
  })

  it('top: ambil baris CPU usage terakhir; swap dalam GiB', () => {
    const top = `CPU usage: 50.0% user, 10.0% sys, 40.0% idle\nCPU usage: 8.3% user, 5.1% sys, 86.6% idle`
    expect(parseCpuTop(top)).toEqual({ pengguna: 8.3, sistem: 5.1 })
    expect(parseCpuTop('tidak ada')).toBeNull()
    const sw = parseSwap('total = 2048.00M  used = 1024.00M  free = 1024.00M  (encrypted)')
    expect(sw).toEqual({ totalGiB: 2, terpakaiGiB: 1 })
  })

  it('buffer cincin menyimpan n terakhir, terlama dulu', () => {
    const c = new Cincin<number>(3)
    for (const x of [1, 2, 3, 4, 5]) c.tambah(x)
    expect(c.daftar()).toEqual([3, 4, 5])
  })
})

const kerja = (o: Partial<Kerja> & { key: string }) =>
  ({
    judul: `Judul ${o.key}`,
    tahap: 'dikerjakan',
    verifikasi: [],
    pertanyaan: [],
    plane: { id: '1', projectId: 'p', status: 'In Progress' },
    ...o,
  }) as unknown as Kerja

const infoSlot = (n: number, branch: string | null, chat = false) => ({
  n,
  chat,
  branch,
  portWeb: 5180 + n,
  api: false,
  web: false,
})

describe('penyusun kolom slot', () => {
  it('tiket bekerja, menunggu karena pertanyaan, dan tanpa sesi', () => {
    const k = [
      kerja({
        key: 'A-1',
        slot: 1,
        sesi: { status: 'bekerja' } as never,
        verifikasi: [
          { kriteria: 'x', hasil: 'lulus', at: '' },
          { kriteria: 'y', hasil: 'belum', at: '' },
        ],
      }),
      kerja({
        key: 'A-2',
        slot: 2,
        sesi: { status: 'berhenti' } as never,
        pertanyaan: [
          { id: 1, teks: 'Lanjut?', usulan: [], at: '', jawaban: null, dijawabPada: null },
        ],
      }),
      kerja({ key: 'A-3', slot: 3, tahap: 'diverifikasi' }),
    ]
    const [c1, c2, c3] = susunKolomSlot({
      slot: [infoSlot(1, 'feat/a-1'), infoSlot(2, 'feat/a-2'), infoSlot(3, 'feat/a-3')],
      kerja: k,
    })
    expect(c1?.status).toBe('bekerja')
    expect(c1?.tiket?.tahapKe).toBe(3)
    expect(c1?.tiket?.kriteria).toEqual({ lulus: 1, total: 2 })
    expect(c2?.status).toBe('menunggu')
    expect(c2?.pertanyaan).toEqual(['Lanjut?'])
    expect(c3?.status).toBe('tanpa-sesi')
    expect(c3?.tiket?.tahapKe).toBe(4)
  })

  it('janggal: branch tanpa tiket aktif; slot chat, integrasi, dan branch netral wajar', () => {
    const kol = susunKolomSlot({
      slot: [infoSlot(1, 'feat/fms-249'), infoSlot(2, 'development'), infoSlot(3, 'feat/x', true)],
      kerja: [kerja({ key: 'B-1', slot: 1, tahap: 'selesai' })],
    })
    expect(kol[0]?.janggal).toContain('feat/fms-249')
    expect(kol[1]?.janggal).toBeNull()
    expect(kol[2]?.janggal).toBeNull()
    const integ = susunKolomSlot({
      slot: [infoSlot(1, 'feat/integrasi')],
      kerja: [],
      integrasiSlot: 1,
    })
    expect(integ[0]?.integrasi).toBe(true)
    expect(integ[0]?.janggal).toBeNull()
  })

  it('tiket kedua di slot yang sama menjadi klaster', () => {
    const [c] = susunKolomSlot({
      slot: [infoSlot(1, 'feat/a')],
      kerja: [kerja({ key: 'A-1', slot: 1 }), kerja({ key: 'A-2', slot: 1 })],
    })
    expect(c?.tiket?.key).toBe('A-1')
    expect(c?.klaster).toEqual(['A-2'])
  })
})

describe('pembersih antrean', () => {
  const antre = (key: string, o: Partial<Kerja> = {}) =>
    kerja({ key, antre: { at: `2026-12-0${key.length}` }, ...o })
  it('membuang tergabung, diarsipkan, di-push, di-merge, selesai; menyisakan yang hidup', () => {
    const { antre: hasil, dibuang } = bersihkanAntrean(
      [
        antre('H-1'),
        antre('G-1'),
        antre('C-1', { plane: { id: '', projectId: '', status: 'Cancelled' } }),
        antre('D-1', { plane: { id: '', projectId: '', status: 'Todo', status_baru: 'Done' } }),
        antre('S-1', { tahap: 'selesai' }),
        antre('M-1', { merge: { at: 'x', head: 'h' } }),
        antre('P-1', { push: { at: 'x' } as never }),
        antre('Q-1', { antre: { at: 'x', slot: 2 } }),
      ],
      ['G-1'],
    )
    expect(hasil.map((x) => x.key)).toEqual(['H-1'])
    expect(dibuang).toBe(6)
  })
})

describe('Workspace: render', () => {
  const sampel = (i: number) => ({
    at: i,
    cpu: { pengguna: 20 + i, sistem: 5, core: 8, beban: 3.1 },
    memori: { tekananPersen: 40, terpakaiGiB: 5, totalGiB: 8, swapGiB: 1, terkompresiGiB: 0.5 },
    slot: { 1: 1024, 2: 512, 3: 256 },
    disk: { sisaGiB: 9, totalGiB: 228 },
  })

  it('titik grafik: diratakan ke kanan, nilai dijepit, path diawali M', () => {
    const t = titikGrafik([0, 50, 200], 100, 60)
    expect(t[2]?.[0]).toBeCloseTo(240)
    expect(t[0]?.[0]).toBeGreaterThan(200)
    expect(t[2]?.[1]).toBe(0)
    expect(t[0]?.[1]).toBe(64)
    expect(pathGaris(t).startsWith('M')).toBe(true)
  })

  it('monitor: empat grafik; kosong → pesan tunggu', () => {
    const h = monitorPerangkat({ sampel: [sampel(1), sampel(2)] })
    expect((h.match(/<svg/g) ?? []).length).toBe(4)
    expect(h).toContain('Memori per slot')
    expect(h).toContain('9 GiB sisa')
    expect(monitorPerangkat({ sampel: [] })).toContain('Menunggu sampel')
  })

  it('pita kesehatan: satu baris hijau bila sehat, merah bila ada yang mati', () => {
    const ok = {
      layanan: [{ nama: 'Postgres', ok: true, saran: '' }],
      komputer: { disk: { sisaGiB: 80 } },
    }
    expect(pitaKesehatan(ok)).toContain('Lingkungan sehat')
    const mati = {
      layanan: [{ nama: 'Authentik', ok: false, saran: 'colima start' }],
      komputer: { disk: { sisaGiB: 9 } },
    }
    const h = pitaKesehatan(mati)
    expect(h).toContain('Lingkungan tidak siap')
    expect(h).toContain('colima start')
    expect(h).toContain('Disk sisa 9 GiB')
  })

  it('kolom slot: tahap, pertanyaan, janggal, chip biaya, dan tanpa tombol aksi', () => {
    const c = {
      n: 1,
      chat: false,
      portWeb: 5181,
      integrasi: false,
      tiket: {
        key: 'A-1',
        judul: 'Judul',
        tahap: 'dikerjakan',
        tahapKe: 3,
        kriteria: { lulus: 1, total: 2 },
      },
      klaster: [],
      status: 'menunggu',
      statusTeks: 'Menunggu kamu',
      pertanyaan: ['Lanjut?'],
      janggal: null,
      terminal: { baris: ['> hai', '⏺ Bash(ls)', '  ⎿  ok'], token: 3_400_000, usd: 4.5 },
    }
    const h = kolomSlot(c)
    expect(h).toContain('Perlu dijawab di chat')
    expect(h).toContain('3,4 jt token')
    expect(h).toContain('$4.50')
    expect(h).toContain('tm-alat')
    expect(h).not.toContain('<button')
    expect(
      kolomSlot({
        ...c,
        tiket: null,
        status: 'kosong',
        pertanyaan: [],
        janggal: 'Memegang branch x tanpa tiket aktif',
        terminal: null,
      }),
    ).toContain('Janggal')
    expect(kelasBaris('> x')).toBe('tm-pengguna')
  })

  it('integrasi dilipat dan memperingatkan tiket diarsipkan; antrean menyebut yang disembunyikan', () => {
    const g = {
      branch: 'feat/integrasi',
      base: 'e174b84c',
      diSlot: null,
      merge: false,
      push: false,
      ci: null,
      langkah: 'Jalankan gerbang CI',
      tiket: [
        { key: 'X-1', status: 'tergabung' },
        { key: 'X-2', status: 'tergabung' },
      ],
      diarsipkan: ['X-2'],
    }
    const h = stripIntegrasi(g)
    expect(h).toContain('<details')
    expect(h).toContain('Tiket tergabung (2)')
    expect(h).toContain('tiket yang diarsipkan')
    expect(h).not.toContain('<button')
    expect(stripAntrean([{ key: 'Y-1', judul: 'j' }], 3)).toContain('3 tiket basi disembunyikan')
  })

  it('halaman penuh memuat semua bagian tanpa tombol aksi', () => {
    const h = halamanWorkspace(
      { layanan: [], komputer: null, kolom: [], integrasi: null, antre: [], antreDibuang: 0 },
      { monitor: { sampel: [sampel(1)] } },
    )
    for (const k of ['ws-pita', 'ws-monitor', 'ws-kolom', 'ws-integrasi', 'ws-antrean'])
      expect(h).toContain(k)
    expect(h).not.toContain('<button')
  })
})

describe('tab slot ponsel', () => {
  const kolom = [
    { n: 1, status: 'idle', tiket: null },
    {
      n: 2,
      status: 'bekerja',
      tiket: { key: 'FMS-1', judul: 'x', tahapKe: 2, kriteria: { lulus: 0, total: 0 } },
    },
    { n: 3, chat: true, status: 'idle', tiket: null },
  ]
  it('bawaan: kolom pertama yang berisi tiket; dipilih yang valid dipakai', () => {
    expect(slotPonsel(kolom)).toBe(1)
    expect(slotPonsel(kolom, 2)).toBe(2)
    expect(slotPonsel(kolom, 9)).toBe(1)
    expect(slotPonsel([{ n: 1 }, { n: 2 }])).toBe(0)
  })
  it('label tab: Slot N dan Chat; tab aktif ditandai', () => {
    expect(kolom.map(labelSlot)).toEqual(['Slot 1', 'Slot 2', 'Chat'])
    const h = tabSlot(kolom, 1)
    expect(h).toContain('data-ws-tab="1" aria-selected="true"')
    expect(h).toContain('data-ws-tab="0" aria-selected="false"')
  })
})
