// Uji tata letak runner: baris Catat temuan menempel di bawah screenshot, kartu kanan
// menutup screenshot paling banyak ±40 px, dan cincin target tidak pernah tertutup kartu.
// Bagian murni + satu uji browser (Playwright, 1440×900, CSS panel sungguhan).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { type Browser, chromium, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { kerangkaLangsung } from '../panel/js/komponen.js'
import { bertumpuk, kotakCincin, perluGeser, tutupan } from '../panel/js/tata-letak.js'

const kotak = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
})

describe('aturan tata letak (murni)', () => {
  test('tutupan hanya dihitung bila bertumpuk vertikal', () => {
    expect(tutupan(kotak(0, 0, 940, 590), kotak(900, 0, 1280, 400))).toBe(40)
    expect(tutupan(kotak(0, 0, 940, 590), kotak(900, 600, 1280, 700))).toBe(0)
    expect(tutupan(kotak(0, 0, 940, 590), kotak(950, 0, 1280, 400))).toBe(0)
  })

  test('kotak cincin dari bbox relatif', () => {
    const c = kotakCincin(
      { bbox: { x: 0.5, y: 0.5, w: 0.1, h: 0.1 } },
      kotak(100, 100, 1100, 700),
      0,
    )
    expect(c).toEqual(kotak(600, 400, 700, 460))
    expect(bertumpuk(kotak(0, 0, 10, 10), kotak(10, 0, 20, 10))).toBe(false)
  })

  test('geser hanya bila sasaran di bawah kartu', () => {
    const shot = kotak(0, 0, 940, 588)
    const kartu = [kotak(900, 0, 1280, 450)]
    const tepi = { bbox: { x: 0.9125, y: 0.552, w: 0.0609, h: 0.05 } }
    expect(perluGeser(tepi, shot, kartu)).toBe(true)
    expect(perluGeser({ bbox: { x: 0.5, y: 0.5, w: 0.1, h: 0.05 } }, shot, kartu)).toBe(false)
    expect(perluGeser({ bbox: { x: 0.95, y: 0.9, w: 0.04, h: 0.05 } }, shot, kartu)).toBe(false)
    expect(perluGeser(null, shot, kartu)).toBe(false)
  })
})

const css = ['tokens.css', 'panel.css']
  .map((f) => readFileSync(path.join(import.meta.dirname, '../panel', f), 'utf8'))
  .join('\n')

describe('tata letak mode langsung di browser', () => {
  let browser: Browser
  let page: Page
  beforeAll(async () => {
    browser = await chromium.launch()
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await page.setContent(
      `<!doctype html><html><head><style>${css}</style></head><body><div class="page"><div class="win"><main class="win-body">${kerangkaLangsung()}</main></div></div></body></html>`,
    )
    await page.evaluate(() => {
      document.getElementById('jl-main')?.style.setProperty('--ar', String(1280 / 800))
      const r = document.getElementById('jl-rincian')
      if (r) r.innerHTML = '<section class="tn-rincian"><div class="tn-r-isi">isi</div></section>'
    })
  }, 30_000)
  afterAll(async () => {
    await browser?.close()
  })

  const kotakEl = (id: string) =>
    page.evaluate((i) => {
      const b = document.getElementById(i)?.getBoundingClientRect()
      return b ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom } : null
    }, id)

  test('desktop: pemutar dan rincian berdampingan; temuan di bawah pemutar', async () => {
    const main = await kotakEl('jl-main')
    const rin = await kotakEl('jl-rincian')
    const note = await kotakEl('rn-note')
    if (!main || !rin || !note) throw new Error('elemen tidak ada')
    expect(rin.left).toBeGreaterThanOrEqual(main.right - 1)
    expect(note.top).toBeGreaterThanOrEqual(main.bottom)
  })

  test('layar langsung berada di dalam kotak pemutar dan menjaga rasio', async () => {
    const shot = await kotakEl('rn-shot')
    const main = await kotakEl('jl-main')
    if (!shot || !main) throw new Error('elemen tidak ada')
    expect(shot.left).toBeGreaterThanOrEqual(main.left - 1)
    expect(shot.right).toBeLessThanOrEqual(main.right + 1)
    expect((shot.right - shot.left) / (shot.bottom - shot.top)).toBeCloseTo(1.6, 1)
  })

  test('ponsel (390 px): rincian bertumpuk di bawah pemutar', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    const main = await kotakEl('jl-main')
    const rin = await kotakEl('jl-rincian')
    if (!main || !rin) throw new Error('elemen tidak ada')
    expect(rin.top).toBeGreaterThanOrEqual(main.bottom - 1)
    const lebar = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(lebar).toBeLessThanOrEqual(391)
  })
})
