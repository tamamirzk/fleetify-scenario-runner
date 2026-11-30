// Aksi pustaka Kerjakan sebagai kelompok (REQ-4) di detail WO: mulai kelompok dari dialog
// pemilih, jeda/lanjutkan, keluarkan/pisahkan anggota, selesaikan (C5) atau kirim ulang (D7),
// hapus dokumentasi (D4), bubarkan, dan akhiri sesi dengan ringkasan kelompok.
// Sasaran memakai peran dan label: kartu kelompok = <section aria-label="Kelompok · n item">.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Locator, Page } from 'playwright'
import { z } from 'zod'
import type { StepCtx } from '../core/types.ts'
import { pilihFoto } from './foto.ts'
import { layar } from './types.ts'

const id = z.string().min(1)
const TAHAN = 3500
const fotoContoh = (i: number) =>
  readFileSync(fileURLToPath(new URL(`./aset/foto${(i % 5) + 1}.png`, import.meta.url)))
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Kartu kelompok aktif (judul "Kelompok · n item", atau n tertentu). */
const kartu = (m: Page, n?: number) =>
  m
    .getByRole('region', { name: n ? `Kelompok · ${n} item` : /^Kelompok · \d+ item$/ })
    .filter({ visible: true })
    .first()

const halamanWo = async (ctx: StepCtx, wo: string) => {
  await ctx.open(`/work-orders/wo/${wo}`)
  await ctx.page.getByText('Dokumentasi pengerjaan').first().waitFor({ timeout: 20_000 })
  await ctx.wait(2000)
}

/** Dialog konfirmasi bertajuk `judul`, lalu tekan `tombol`; tunggu sampai tertutup. */
async function konfirmasi(ctx: StepCtx, judul: string | RegExp, tombol: string | RegExp) {
  const { page: m, k } = ctx
  const dlg = m.getByRole('dialog').filter({ hasText: judul }).last()
  await dlg.waitFor({ timeout: 10_000 })
  await ctx.wait(2500)
  await k.click(m, dlg.getByRole('button', { name: tombol, exact: typeof tombol === 'string' }))
  await dlg.waitFor({ state: 'hidden', timeout: 20_000 })
  await ctx.wait(2000)
  return dlg
}

async function teksDialog(dlg: Locator) {
  return (await dlg.innerText()).replace(/\s+/g, ' ').trim()
}

export const mulaiKelompok = layar({
  ringkasan:
    'Mekanik membuka WO, menekan Kerjakan sebagai kelompok, melihat tab Bisa dipilih / Tidak bisa dipilih, mencentang item, lalu Mulai kelompok (n); kartu "Kelompok · n item" muncul.',
  hasil: '{ bisa, tidak } jumlah item di tab Bisa dipilih dan Tidak bisa dipilih',
  argumen: z
    .object({
      wo: id,
      item: z.array(z.string().min(2)).min(2).describe('nama barang yang dicentang'),
      mulaiSendiri: z
        .string()
        .min(2)
        .optional()
        .describe('item yang lebih dulu dimulai sendiri, supaya tab Tidak bisa dipilih berisi'),
    })
    .strict(),
  urai: (a) => `Mulai kelompok ${a.item.length} item`,
  async jalankan(ctx, a) {
    const { page: m, k } = ctx
    await halamanWo(ctx, a.wo)
    if (a.mulaiSendiri) {
      // Kartu item terkecil yang memuat nama item dan tombol Mulai-nya sendiri.
      const tombolMulai = m
        .locator('div')
        .filter({ hasText: a.mulaiSendiri })
        .filter({ has: m.getByRole('button', { name: 'Mulai', exact: true }) })
        .last()
        .getByRole('button', { name: 'Mulai', exact: true })
      await tombolMulai.scrollIntoViewIfNeeded()
      await k.click(m, tombolMulai, TAHAN)
      await konfirmasi(ctx, `Mulai mengerjakan ${a.mulaiSendiri}?`, 'Mulai')
    }
    const mulai = m.getByRole('button', { name: 'Kerjakan sebagai kelompok' }).first()
    await mulai.scrollIntoViewIfNeeded()
    await k.click(m, mulai, TAHAN)
    const dlg = m.getByRole('dialog').filter({ hasText: 'Kerjakan sebagai kelompok' })
    await dlg.waitFor({ timeout: 10_000 })
    const tabBisa = dlg.getByRole('button', { name: /^Bisa dipilih \(\d+\)/ })
    const tabTidak = dlg.getByRole('button', { name: /^Tidak bisa dipilih \(\d+\)/ })
    await tabBisa.waitFor({ timeout: 15_000 })
    const angka = async (l: Locator) => Number(/\((\d+)\)/.exec(await l.innerText())?.[1] ?? NaN)
    const bisa = await angka(tabBisa)
    const tidak = await angka(tabTidak)
    ctx.log(`Bisa dipilih ${bisa}, tidak bisa dipilih ${tidak}`)
    await ctx.wait(2000)
    await k.click(m, tabTidak, 2500)
    await ctx.wait(2500)
    await k.click(m, tabBisa, 2000)
    await ctx.wait(1500)
    const tombol = dlg.getByRole('button', { name: /^Mulai kelompok/ })
    for (const [i, nama] of a.item.entries()) {
      await k.click(m, dlg.getByRole('checkbox', { name: `Pilih ${nama}` }), 1800)
      if (i === 0 && !(await tombol.isDisabled()))
        ctx.note('Mulai kelompok aktif padahal baru 1 item dicentang (harusnya minimal 2)')
    }
    const n = a.item.length
    await k.click(m, dlg.getByRole('button', { name: `Mulai kelompok (${n})` }), TAHAN)
    await dlg.waitFor({ state: 'hidden', timeout: 20_000 })
    await kartu(m, n).waitFor({ timeout: 15_000 })
    await kartu(m, n).scrollIntoViewIfNeeded()
    await ctx.wait(2500)
    return { bisa, tidak }
  },
})

export const jedaKelompok = layar({
  ringkasan:
    'Tekan Jeda atau Lanjutkan di kartu kelompok, konfirmasi, lalu pastikan chip berganti (Dijeda / Sedang dikerjakan).',
  argumen: z.object({ wo: id, aksi: z.enum(['jeda', 'lanjutkan']) }).strict(),
  urai: (a) => (a.aksi === 'jeda' ? 'Jeda kelompok' : 'Lanjutkan kelompok'),
  async jalankan(ctx, a) {
    const { page: m, k } = ctx
    await halamanWo(ctx, a.wo)
    const card = kartu(m)
    await card.waitFor({ timeout: 15_000 })
    await card.scrollIntoViewIfNeeded()
    const jeda = a.aksi === 'jeda'
    await k.click(m, card.getByRole('button', { name: jeda ? 'Jeda' : 'Lanjutkan', exact: true }))
    await konfirmasi(
      ctx,
      jeda ? /Jeda kelompok \d+ item\?/ : /Lanjutkan kelompok \d+ item\?/,
      jeda ? 'Jeda' : 'Lanjutkan',
    )
    await card
      .getByText(jeda ? 'Dijeda' : 'Sedang dikerjakan', { exact: true })
      .first()
      .waitFor({ timeout: 10_000 })
    await card
      .getByRole('button', { name: jeda ? 'Lanjutkan' : 'Jeda', exact: true })
      .waitFor({ timeout: 10_000 })
    await ctx.wait(2000)
  },
})

export const keluarkanAnggota = layar({
  ringkasan:
    'Tekan × pada satu anggota kelompok, konfirmasi Keluarkan; kelompok berkurang satu item.',
  argumen: z.object({ wo: id, item: z.string().min(2).describe('nama barang anggota') }).strict(),
  urai: (a) => `Keluarkan ${a.item} dari kelompok`,
  async jalankan(ctx, a) {
    const { page: m, k } = ctx
    await halamanWo(ctx, a.wo)
    const card = kartu(m)
    await card.waitFor({ timeout: 15_000 })
    const n = Number(/(\d+) item/.exec((await card.getAttribute('aria-label')) ?? '')?.[1])
    const x = card.getByRole('button', { name: `Keluarkan ${a.item} dari kelompok` })
    await x.scrollIntoViewIfNeeded()
    await k.click(m, x, TAHAN)
    await konfirmasi(ctx, `Keluarkan ${a.item} dari kelompok?`, 'Keluarkan')
    await kartu(m, n - 1).waitFor({ timeout: 15_000 })
    await kartu(m, n - 1).scrollIntoViewIfNeeded()
    await ctx.wait(2000)
  },
})

export const selesaikanKelompok = layar({
  ringkasan:
    'Isi catatan dan foto kelompok (unggahan lewat pemilih file), tekan Selesai (n item), periksa ringkasan C5, lalu Selesai. Dengan tanpaPerubahan: tekan Perbarui dokumentasi apa adanya dan konfirmasi D7 Kirim ulang.',
  hasil: '{ ringkasan } teks dialog C5 atau D7',
  argumen: z
    .object({
      wo: id,
      catatan: z.string().min(3).optional().describe('tanpa ini catatan tidak diubah'),
      foto: z.number().int().min(0).max(10).default(0).describe('banyak foto yang ditambahkan'),
      tanpaPerubahan: z
        .boolean()
        .default(false)
        .describe('kirim ulang kelompok yang ditolak apa adanya (dialog D7)'),
    })
    .strict(),
  urai: (a) =>
    a.tanpaPerubahan
      ? 'Kirim ulang dokumentasi kelompok tanpa perubahan'
      : `Selesaikan kelompok${a.foto ? ` dengan ${a.foto} foto` : ''}`,
  async jalankan(ctx, a) {
    const { page: m, k } = ctx
    await halamanWo(ctx, a.wo)
    const card = kartu(m)
    await card.waitFor({ timeout: 15_000 })
    await card.scrollIntoViewIfNeeded()
    const n = Number(/(\d+) item/.exec((await card.getAttribute('aria-label')) ?? '')?.[1])
    if (a.catatan) {
      const note = card.getByRole('textbox', { name: /^Catatan pengerjaan/ })
      await k.fill(m, note, a.catatan, TAHAN)
    }
    if (a.foto) {
      await pilihFoto.jalankan(ctx, {
        dalam: { peran: 'region', nama: `/^Kelompok · ${n} item$/` },
        jumlah: a.foto,
      })
      await card
        .getByText(new RegExp(`Foto pengerjaan\\* · ${a.foto} dari`))
        .waitFor({ timeout: 15_000 })
        .catch(() => ctx.note(`Penghitung foto kelompok tidak menunjukkan ${a.foto}`))
      await ctx.wait(2000)
    }
    if (a.tanpaPerubahan) {
      await k.click(m, card.getByRole('button', { name: 'Perbarui dokumentasi', exact: true }))
      const dlg = m.getByRole('dialog').filter({ hasText: 'Kirim ulang tanpa perubahan?' })
      await dlg.waitFor({ timeout: 10_000 })
      const ringkasan = await teksDialog(dlg)
      await konfirmasi(ctx, 'Kirim ulang tanpa perubahan?', 'Kirim ulang')
      return { ringkasan }
    }
    await k.click(m, card.getByRole('button', { name: `Selesai (${n} item)` }), TAHAN)
    const judul = `Selesaikan ${n} item sekaligus?`
    const dlg = m.getByRole('dialog').filter({ hasText: judul })
    await dlg.waitFor({ timeout: 10_000 })
    const ringkasan = await teksDialog(dlg)
    if (a.catatan && !ringkasan.includes(`Catatan: ${a.catatan}`))
      throw new Error(`Ringkasan C5 tidak memuat catatan: ${ringkasan}`)
    if (a.foto && !ringkasan.includes(`Foto: ${a.foto}`))
      throw new Error(`Ringkasan C5 tidak memuat "Foto: ${a.foto}": ${ringkasan}`)
    await ctx.wait(3000)
    await konfirmasi(ctx, judul, 'Selesai')
    return { ringkasan }
  },
})

export const akhiriSesiKelompok = layar({
  ringkasan:
    'Isi catatan serah terima, tekan Akhiri sesi, baca ringkasan Selesai di sesi ini / Belum selesai di dialog (judul "Akhiri sesi?" atau "Akhiri sesi dengan item belum selesai?"), lalu konfirmasi.',
  hasil: '{ ringkasan } teks dialog Akhiri sesi',
  argumen: z
    .object({
      wo: id,
      catatan: z.string().min(3),
      selesai: z.number().int().min(0).optional().describe('jumlah item "Selesai di sesi ini"'),
      belum: z.number().int().min(0).optional().describe('jumlah item "Belum selesai"'),
    })
    .strict(),
  urai: () => 'Akhiri sesi dan periksa ringkasannya',
  async jalankan(ctx, a) {
    const { page: f, k } = ctx
    await halamanWo(ctx, a.wo)
    const note = f
      .getByLabel('Catatan serah terima', { exact: true })
      .filter({ visible: true })
      .first()
    await note.scrollIntoViewIfNeeded()
    await k.fill(f, note, a.catatan, TAHAN)
    await k.click(
      f,
      f.getByRole('button', { name: /^(Akhiri sesi|Tutup sesi & verifikasi)$/ }).first(),
      TAHAN,
    )
    const judul = /Akhiri sesi( dengan item belum selesai)?\?|Foto belum terunggah/
    const dlg = f.getByRole('dialog').filter({ hasText: judul }).last()
    await dlg.waitFor({ timeout: 10_000 })
    await ctx.wait(1500)
    const ringkasan = await teksDialog(dlg)
    ctx.log(`Dialog akhiri sesi: ${ringkasan.slice(0, 300)}`)
    const cek = (label: string, n?: number) => {
      if (n === undefined) return
      if (!new RegExp(`${esc(label)}\\s*${n} item`).test(ringkasan))
        throw new Error(`Dialog akhiri sesi tidak menunjukkan "${label} ${n} item": ${ringkasan}`)
    }
    cek('Selesai di sesi ini', a.selesai)
    cek('Belum selesai', a.belum)
    await ctx.wait(3500)
    await k.click(f, dlg.getByRole('button', { name: 'Akhiri sesi', exact: true }), 3000)
    await dlg.waitFor({ state: 'hidden', timeout: 20_000 })
    await ctx.wait(3000)
    return { ringkasan }
  },
})

export const aksiAnggota = layar({
  ringkasan:
    'Di dokumentasi kelompok yang sudah selesai: ⋮ pada satu anggota lalu Pisahkan item (D3), atau Hapus dokumentasi kelompok dengan alasan (D4), atau Bubarkan kelompok yang sedang berjalan.',
  argumen: z
    .object({
      wo: id,
      aksi: z.enum(['pisahkan', 'hapus', 'bubarkan']),
      item: z
        .string()
        .min(2)
        .optional()
        .describe(
          'anggota yang dipisahkan (pisahkan) atau tempat tombol Hapus dokumentasi (hapus)',
        ),
      alasan: z.string().min(3).optional().describe('alasan penghapusan (aksi hapus)'),
    })
    .strict(),
  urai: (a) =>
    ({
      pisahkan: `Pisahkan ${a.item ?? 'item'} dari kelompok`,
      hapus: 'Hapus dokumentasi kelompok',
      bubarkan: 'Bubarkan kelompok',
    })[a.aksi],
  async jalankan(ctx, a) {
    const { page: m, k } = ctx
    await halamanWo(ctx, a.wo)
    if (a.aksi === 'pisahkan') {
      if (!a.item) throw new Error('aksi pisahkan butuh argumen item')
      const more = m.getByRole('button', { name: `Aksi lain untuk ${a.item}` }).first()
      await more.scrollIntoViewIfNeeded()
      await k.click(m, more, TAHAN)
      await k.click(m, m.getByRole('menuitem', { name: 'Pisahkan item' }), 2500)
      await konfirmasi(ctx, `Pisahkan ${a.item} dari kelompok?`, 'Pisahkan')
      return
    }
    if (a.aksi === 'bubarkan') {
      const card = kartu(m)
      await card.waitFor({ timeout: 15_000 })
      const b = card.getByRole('button', { name: 'Bubarkan kelompok' })
      await b.scrollIntoViewIfNeeded()
      await k.click(m, b, TAHAN)
      await konfirmasi(ctx, 'Bubarkan kelompok?', 'Bubarkan')
      await card.waitFor({ state: 'hidden', timeout: 15_000 })
      return
    }
    // Tombol Hapus dokumentasi pada anggota (atau Hapus dokumentasi kelompok di mode ubah).
    const hapus = (
      a.item
        ? m
            .locator('div')
            .filter({ hasText: a.item })
            .filter({ has: m.getByRole('button', { name: 'Hapus dokumentasi', exact: true }) })
            .last()
        : m
    )
      .getByRole('button', { name: /^Hapus dokumentasi( kelompok)?$/ })
      .filter({ visible: true })
      .first()
    await hapus.scrollIntoViewIfNeeded()
    await k.click(m, hapus, TAHAN)
    const dlg = m.getByRole('dialog').filter({ hasText: 'Hapus dokumentasi kelompok?' }).last()
    await dlg.waitFor({ timeout: 10_000 })
    const alasan = dlg.getByRole('textbox').first()
    if (a.alasan && (await alasan.count())) await k.fill(m, alasan, a.alasan, 2500)
    await ctx.wait(2000)
    await k.click(m, dlg.getByRole('button', { name: 'Hapus', exact: true }), 2500)
    await dlg.waitFor({ state: 'hidden', timeout: 20_000 })
    await ctx.wait(2000)
  },
})

export const putuskanSesiKelompok = layar({
  ringkasan:
    'Verifikator memeriksa blok kelompok di hasil sesi, mengisi catatan pemeriksaan dan foto (unggahan lewat pemilih file, untuk jalan yang memakai storage-foto), lalu Tolak sesi atau Setujui sesi.',
  argumen: z
    .object({
      wo: id,
      keputusan: z.enum(['tolak', 'setujui']),
      catatan: z.string().min(3),
      foto: z.number().int().min(0).max(5).default(0).describe('banyak foto pemeriksaan'),
      kelompok: z
        .number()
        .int()
        .min(2)
        .optional()
        .describe('pastikan blok "Kelompok · n item" tampil di hasil sesi'),
    })
    .strict(),
  urai: (a) =>
    a.keputusan === 'tolak' ? 'Tolak sesi dengan catatan dan foto' : 'Setujui sesi dengan catatan',
  async jalankan(ctx, a) {
    const { page: f, k } = ctx
    await halamanWo(ctx, a.wo)
    if (a.kelompok) {
      const blok = kartu(f, a.kelompok)
      await blok.waitFor({ timeout: 15_000 })
      await blok.scrollIntoViewIfNeeded()
      await ctx.wait(3000)
    }
    const review = f
      .getByLabel(/^Catatan pemeriksaan/)
      .filter({ visible: true })
      .first()
    await review.scrollIntoViewIfNeeded()
    await k.fill(f, review, a.catatan, TAHAN)
    const form = review.locator('xpath=ancestor::div[contains(@class,"MuiStack-root")][1]')
    for (let i = 0; i < a.foto; i++) {
      await ctx.lib.controller().gate()
      await form
        .locator('input[type=file]')
        .first()
        .setInputFiles({
          name: `periksa-${i + 1}.png`,
          mimeType: 'image/png',
          buffer: fotoContoh(i + 2),
        })
      await ctx.wait(1500)
    }
    const tolak = a.keputusan === 'tolak'
    const tombol = form.getByRole('button', { name: tolak ? 'Tolak sesi' : 'Setujui sesi' })
    await expectEnabled(tombol)
    await k.click(f, tombol, TAHAN)
    const dlg = f.getByRole('dialog').last()
    await dlg.waitFor({ timeout: 10_000 })
    await ctx.wait(3000)
    await k.click(
      f,
      dlg.getByRole('button', { name: tolak ? 'Tolak' : 'Setujui', exact: true }),
      3000,
    )
    await dlg.waitFor({ state: 'hidden', timeout: 20_000 })
    await ctx.wait(3500)
  },
})

/** Tunggu tombol aktif (mis. menunggu foto selesai diunggah). */
async function expectEnabled(l: Locator, ms = 15_000) {
  const akhir = Date.now() + ms
  while (Date.now() < akhir) {
    if (await l.isEnabled()) return
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error('Tombol keputusan sesi tetap nonaktif (catatan atau foto belum lengkap?)')
}
