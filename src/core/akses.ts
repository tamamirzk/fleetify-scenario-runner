// Pagar akses panel dari luar laptop (--lan / --tunnel). Dari luar panel BACA-SAJA: semua selain
// GET/HEAD ditolak, bukan hanya daftar aksi berdampak (daftar mudah tertinggal saat endpoint tulis
// baru ditambah). GET yang berefek (buka editor, nyalakan, dll.) tetap ditolak lewat pola di bawah.
const GET_BEREFEK = /push|qolab|plane|\/reset|\/migrasi|\/nyalakan|\/matikan|\/hentikan|\/buka/

/** Boleh dari luar laptop? Hanya baca. Terminal sesi (baca-saja) tetap boleh. */
export function aksesBacaSaja(method: string | undefined, pathname: string): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false
  return !GET_BEREFEK.test(pathname)
}
