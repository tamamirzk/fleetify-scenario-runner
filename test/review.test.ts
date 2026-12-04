import { describe, expect, it } from 'vitest'
import { lapisanKode } from '../panel/js/kerja.js'
import { bagianPerhatian, jenisBagian } from '../src/core/catatan.ts'

const kode = {
  commits: [
    {
      berkas: [
        { path: 'Backend/prisma/schema/migrations/2026_x/migration.sql', tambah: 39, hapus: 0 },
        { path: 'Backend/src/modules/fleet/x.ts', tambah: 100, hapus: 10 },
        { path: 'Backend/src/modules/fleet/__tests__/x.test.ts', tambah: 50, hapus: 0 },
        { path: 'Frontend/src/modules/fleet/Dialog.tsx', tambah: 80, hapus: 5 },
        { path: 'Frontend/src/shared/i18n/locales/id.json', tambah: 20, hapus: 1 },
        { path: 'Frontend/src/shared/i18n/locales/en.json', tambah: 20, hapus: 1 },
      ],
    },
  ],
}

describe('ringkasan kode per lapisan dan catatan perhatian (R-9.2)', () => {
  it('perubahan kode dikelompokkan per lapisan dalam urutan tetap', () => {
    expect(lapisanKode(kode).map((x) => [x.lapisan, x.berkas, x.tambah])).toEqual([
      ['DB: migrasi & skema', 1, 39],
      ['Backend', 1, 100],
      ['Frontend', 1, 80],
      ['Teks (i18n)', 2, 40],
      ['Tes', 1, 50],
    ])
  })

  it('"Perlu diperhatikan" dikenali sebagai bagian sendiri; komentar panduan dibuang', () => {
    expect(jenisBagian('Perlu diperhatikan')).toBe('perhatian')
    expect(jenisBagian('Risiko')).toBe('perhatian')
    expect(
      bagianPerhatian(
        '## Perlu diperhatikan\n<!-- panduan -->\nMigrasi menyentuh tabel besar.\n## Kendala\nx',
      ),
    ).toBe('Migrasi menyentuh tabel besar.')
  })
})
