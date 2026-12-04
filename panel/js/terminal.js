// Render terminal ala Claude Code, dipakai bersama oleh Workspace dan (nanti) halaman Kerja.
// Fungsi murni: baris teks dari GET /api/workspace (terminal.baris) atau /api/kerja/<KEY>/terminal
// → HTML berkelas tm-*. Gaya ada di panel.css (.tm-*).
import { esc } from './komponen.js'

const RE_ALAT = /^⏺ ([A-Z][A-Za-z_]*)\(/

/** Kelas gaya satu baris terminal menurut awalannya. Baris lanjutan (spasi) dikembalikan 'tm-lanjut'. */
export function kelasBaris(t) {
  if (t.startsWith('> ')) return 'tm-pengguna'
  if (RE_ALAT.test(t)) return 'tm-alat'
  if (t.startsWith('⏺')) return 'tm-balas'
  if (t.startsWith('✻')) return 'tm-pikir'
  if (/^\s*⎿\s+⚠/.test(t) || t.startsWith('⚠')) return 'tm-hasil tm-peringatan'
  if (/^\s*⎿/.test(t)) return 'tm-hasil'
  if (t.startsWith('  ')) return 'tm-lanjut'
  return 'tm-lain'
}

/** HTML satu baris: nama alat ditebalkan; baris kosong tetap setinggi satu baris. */
export function barisHtml(t, kelas = kelasBaris(t)) {
  const alat = RE_ALAT.exec(t)
  const isi = alat ? `⏺ <b>${esc(alat[1])}</b>${esc(t.slice(2 + alat[1].length))}` : esc(t)
  return `<div class="${kelas}">${isi || '&nbsp;'}</div>`
}

/**
 * Seluruh baris jadi HTML. Baris lanjutan (awalan spasi, bukan ⎿) mewarisi gaya baris induknya
 * supaya isi pesan beberapa baris tampil satu warna.
 * @param {string[]} baris
 */
export function barisTerminalHtml(baris) {
  let induk = 'tm-lain'
  return (baris ?? [])
    .map((b) => {
      let k = kelasBaris(b)
      if (k === 'tm-lanjut') k = induk === 'tm-alat' ? 'tm-lanjut' : induk
      else induk = k.split(' ')[0]
      return barisHtml(b, k)
    })
    .join('')
}
