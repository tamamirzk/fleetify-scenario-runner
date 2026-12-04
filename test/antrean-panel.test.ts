import { describe, expect, it } from 'vitest'
import { butirTertahan, stripMini } from '../panel/js/dasbor.js'
import { isiPilihSlot } from '../panel/js/workspace.js'
import { butuhKamu, lajurKerja } from '../src/core/butuh-kamu.ts'
import { kerjaLokal } from '../src/core/kerja-lokal.ts'

const ok = { ok: true, masalah: [] } as never

describe('antrean per slot di panel', () => {
  it('dialog Ambil menawarkan antre di slot terisi', () => {
    const h = isiPilihSlot('FMS-9', [
      { n: 1, keadaan: 'klaster', pemakai: [{ key: 'FMS-10' }], keterangan: 'k' },
      { n: 2, keadaan: 'kosong', pemakai: [], keterangan: 'k' },
    ])
    expect(h).toContain('value="antre:1"')
    expect(h).not.toContain('value="antre:2"')
    expect(h).toContain('value="antre"')
  })
  it('strip Dashboard menyebut jumlah antrean', () => {
    const h = stripMini({
      slot: [
        { n: 1, pemakai: ['FMS-10'], antre: 2, api: false, web: false, sesi: null, chat: false },
      ],
      komputer: { beban: 1, core: 8, memoriBebas: 50, diskSisa: 100, peringatan: 0 },
    })
    expect(h).toContain('FMS-10 · antre 2')
  })
  it('butir antrean tertahan: alasan, sisa antrean, dan pilihan tujuan', () => {
    const h = butirTertahan({
      slot: 1,
      oleh: 'FMS-10',
      judulOleh: 'x',
      alasan: 'menunggu review ◆B',
      antrean: [{ key: 'FMS-11', judul: 'a' }],
    })
    expect(h).toContain('Antrean slot 1 tertahan oleh FMS-10 (menunggu review ◆B)')
    expect(h).toContain('data-db-sisa="1"')
    expect(h).toContain('Pindahkan sisa antrean ke slot lain')
    expect(h).not.toContain('<option value="1">')
    expect(h).toContain('<option value="global">')
  })
})

describe('Butuh kamu untuk pergantian otomatis', () => {
  const k = {
    ...kerjaLokal('FMS-11', 'T', 's', '2026-11-19T00:00:00.000Z'),
    url: 'https://p',
    plane: { id: '1', projectId: 'p', status: 'Todo' },
  }
  it('dilewati: tampil dengan alasan; gagal: tampil; hilang bila sudah punya slot', () => {
    const lewat = {
      ...k,
      peringatanAntre: {
        at: 'x',
        jenis: 'dilewati',
        slot: 1,
        alasan: 'sudah selesai di Qolab (Done)',
      },
    } as never
    const b = butuhKamu(lewat, { brief: ok, akhir: ok })
    expect(b?.alasan).toBe('Dilewati dari antrean slot 1: sudah selesai di Qolab (Done)')
    expect(lajurKerja(lewat, { brief: ok, akhir: ok }).lajur).toBe('butuh')
    const gagal = {
      ...k,
      peringatanAntre: { at: 'x', jenis: 'gagal', slot: 1, alasan: 'kotor' },
    } as never
    expect(butuhKamu(gagal, { brief: ok, akhir: ok })?.alasan).toContain(
      'Penempatan otomatis ke slot 1 gagal',
    )
    expect(
      butuhKamu({ ...(gagal as object), slot: 1 } as never, { brief: ok, akhir: ok })?.alasan ?? '',
    ).not.toContain('gagal')
  })
  it('lajur antre menyebut slot tujuan', () => {
    const a = { ...k, tahap: 'didokumentasikan', antre: { at: 'x', slot: 2, urutan: 1 } } as never
    const l = lajurKerja(a, { brief: ok, akhir: ok })
    expect(l.lajur).toBe('antre')
    expect(l.alasan).toBe('Antre di slot 2')
    expect(
      lajurKerja({ ...(a as object), antre: { at: 'x' } } as never, { brief: ok, akhir: ok })
        .alasan,
    ).toBe('Menunggu slot kosong')
  })
})
