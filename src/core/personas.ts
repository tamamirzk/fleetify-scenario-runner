// Persona tenant seed v2 (MBL dan, untuk skenario lintas tenant, bengkel Demo). Kunci = awalan email
// anggota, dipakai untuk impersonasi; segmen sebelum titik pertama = slug tenant.
export const PERSONAS = {
  'mbl.superintendent': 'Bagus (Superintendent)',
  'mbl.plant-superintendent': 'Andi (Plant Superintendent)',
  'mbl.planner': 'Putri (Planner)',
  'mbl.foreman.beta': 'Bima (Foreman Beta)',
  'mbl.foreman': 'Fajar (Foreman)',
  'mbl.supervisor': 'Surya (Supervisor)',
  'mbl.mechanic': 'Made (Mekanik)',
  'mbl.storekeeper': 'Wati (Penjaga Gudang)',
  'mbl.purchasing': 'Purnomo (Purchasing)',
  'mbl.dispatcher': 'Dedi (Dispatcher)',
  'mbl.mcr': 'Mira (Pelapor)',
  'mbl.driver': 'Doni (Driver)',
  // Tenant lain (skenario lintas tenant, mis. bengkel terhubung): awalan = slug tenant.
  'demo.client': 'Demo Client (Admin Bengkel)',
  'demo.engineer': 'Sari (Engineer Bengkel)',
  'demo.mechanic': 'Budi (Mekanik Bengkel)',
} as const

export type PersonaId = keyof typeof PERSONAS
export const PERSONA_IDS = Object.keys(PERSONAS) as [PersonaId, ...PersonaId[]]

/** Persona yang bekerja dari ponsel: jendela berganti ke ukuran ponsel saat menjadi persona ini. */
export const PERSONA_PONSEL: ReadonlySet<string> = new Set(['mbl.driver', 'mbl.mechanic'])
export const pakaiPonsel = (who: string): boolean => PERSONA_PONSEL.has(who)

export const personaName = (who: string): string => (PERSONAS as Record<string, string>)[who] ?? who
