// Deteksi tiket diarsipkan di gabungan integrasi: lewat status Qolab (batal/arsip) ATAU branch tiket
// yang cocok dengan pola arsip di config (INTEGRASI_ARSIP_BRANCH, mis. branch yang dibatalkan tapi
// statusnya di Qolab belum diubah).

/** Cocokkan nama branch dengan pola; `*` = sembarang karakter, tanpa `*` = sama persis. */
export function cocokPola(branch: string, pola: string): boolean {
  if (!pola) return false
  const re = new RegExp(
    `^${pola
      .split('*')
      .map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
  )
  return re.test(branch)
}

const STATUS_ARSIP = /^(cancel+ed|archiv|batal)/i

/** Kunci tiket gabungan yang diarsipkan: status Qolab batal/arsip, atau branch cocok salah satu pola. */
export function tiketDiarsipkan(
  tiket: { key: string; branch?: string }[],
  statusQolab: (key: string) => string,
  pola: string[],
): string[] {
  return tiket
    .filter(
      (t) =>
        STATUS_ARSIP.test(statusQolab(t.key)) ||
        (!!t.branch && pola.some((p) => cocokPola(t.branch as string, p))),
    )
    .map((t) => t.key)
}
