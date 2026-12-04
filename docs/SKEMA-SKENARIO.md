# Skema skenario JSON

Untuk AI dan developer yang **menulis** skenario. Satu skenario = satu berkas JSON berisi langkah dan aksi sederhana; hal yang rumit (membuat data, approval berlapis, serah terima, dialog panjang) dipanggil **dengan nama** dari pustaka TypeScript di `src/pustaka/`. Panel dan `bun run check:scenarios` memvalidasi berkas dengan skema zod (`src/core/skema.ts`) dan aturan di `src/core/rules.ts`; berkas yang tidak valid ditandai di panel dan tidak bisa diputar.

Cara kerja dan alur: [MENULIS-SKENARIO.md](MENULIS-SKENARIO.md). Konteks dan larangan: [BRIEF.md](BRIEF.md).

## Lokasi dan nama

```
scenarios/<modul>/<slug>.json      mis. scenarios/pengadaan/pinjaman-alat.json
```

- `<modul>` = folder modul (Project › Modul › Skenario di panel) dan **harus sama dengan field `modul`** (aturan
  `modul-folder`). Nama tampilan dan urutan modul diatur di `src/core/project.ts`. Tiket Plane ditulis di field `tiket`,
  bukan lewat nama folder.
- `<slug>` kebab-case, sama dengan field `slug`, dan **unik di semua modul** (riwayat disimpan di `runs/<slug>/`).
- Kerangka baru: `bun run new <modul> <slug> [FMS-123]` (dari `templates/skenario.json`).

## Grup dan alur

Grup mengikuti tiga perjalanan di Manajemen Workflow v2, ditambah segmen pengadaan yang dipakai bersama:

| Grup (`modul`) | Nama di panel | Alur lurus |
|---|---|---|
| `insidentil` | Perbaikan Insidentil | Tiket → vonis → Order → pemeriksaan + RPL → penawaran → approval anggaran → WO → material → sesi kerja → verifikasi akhir → selesai |
| `pengadaan` | Pengadaan & Gudang | MR → serah kurang → PR → PO → GR → MR lanjutan → serah lengkap |
| `terjadwal` | Perbaikan Terjadwal | Jadwal → Order PB → WO → material → selesai → riwayat unit |
| `ban` | Perbaikan Ban | Tiket ban → pemeriksaan → ganti ban lewat WO → ban lama ke Tahan → gudang |
| `spk-manual` | SPK Manual | Order dari jadwal di bengkel internal → penawaran → MR → dokumentasi manual |
| `bengkel-terhubung` | Bengkel Terhubung | **Lintas tenant**: Order klien → kiriman ke bengkel terhubung → penawaran bengkel → persetujuan klien → WO bengkel → progres baca-saja di klien → verifikasi klien → selesai |
| `approval` | Approval & Hak Akses | Tanpa alur lurus: mekanisme lintas grup |
| `lingkungan` | Lingkungan | Persiapan lingkungan |

Tiap grup punya satu **alur lurus** (`"alur": { "jenis": "lurus" }`), yaitu jalur bahagia dari awal sampai akhir. Skenario lain di grup itu adalah **alur belok**: berjalan sama dengan alur lurus sampai satu langkah, lalu di langkah itu mengambil jalan lain. `langkah` adalah nomor langkah alur lurus tempat belokan terjadi, mis. `{ "jenis": "belok", "dari": "insidentil-lurus", "langkah": 14 }` untuk sesi kerja yang ditolak saat diverifikasi (langkah 14 alur lurus: Fajar memverifikasi hasil Sesi 1). Panel menulisnya sebagai "↳ Belok di langkah 14 · Fajar memverifikasi hasil Sesi 1". Panel menampilkan alur lurus di atas dan belokan di bawahnya, berurut menurut langkah beloknya; **Putar semua** mengikuti urutan yang sama. Skenario tanpa `alur` tampil di akhir grup.

Aturan `alur` (diperiksa `check:scenarios`, tidak menghalangi pemutaran): satu alur lurus per grup; `dari` harus alur lurus di grup yang sama; `langkah` tidak melebihi jumlah langkah alur lurus.

## Contoh minimal

```json
{
  "slug": "buka-barang",
  "judul": "Wati membuka barang baru",
  "tujuan": "Membuktikan barang baru tampil dengan SKU-nya di detail barang.",
  "modul": "pengadaan",
  "tiket": ["FMS-0"],
  "estimasi": "2 menit",
  "persona": [{ "siapa": "mbl.storekeeper", "peran": "membuka barang" }],
  "data": ["Satu barang baru \"Uji SR Contoh <stempel>\" dengan saldo awal 5 di WH-ALPHA"],
  "setelan": [],
  "prasyarat": [],
  "catatan": [],
  "siapkan": [
    { "siapkan": "barang", "simpan": "barang", "gudang": "WH-ALPHA", "kode": "SR-CTH", "nama": "Uji SR Contoh", "jumlah": 5 }
  ],
  "langkah": [
    {
      "id": "buka-barang",
      "judul": "Wati membuka barang yang baru dibuat",
      "sebagai": "mbl.storekeeper",
      "harusTerlihat": "Detail barang tampil dengan SKU-nya",
      "aksi": [
        { "buka": "/inventory/items/{barang.id}" },
        { "banner": "Wati membuka {barang.nama}", "tahan": 3000 },
        { "pastikanTerlihat": "{barang.sku}" }
      ]
    }
  ]
}
```

Contoh lengkap: `scenarios/pengadaan/pinjaman-alat.json`.

## Field tingkat atas

Field yang tidak tercantum ditolak (salah ketik ketahuan).

| Field | Wajib | Isi |
|---|---|---|
| `slug` | ya | Sama dengan nama berkas |
| `judul` | ya | Judul singkat |
| `tujuan` | ya | Satu kalimat "Membuktikan …" (min. 20 huruf) |
| `modul` | ya | Grup: `insidentil`, `pengadaan`, `terjadwal`, `ban`, `spk-manual`, `bengkel-terhubung`, `approval`, `lingkungan`; sama dengan nama folder (lihat [Grup dan alur](#grup-dan-alur)) |
| `tiket` | ya | `["FMS-63"]`, boleh kosong. Tampil sebagai chip Plane bertautan `TICKET_URL` + kunci (tanpa sinkron) |
| `pemilik` | | Nama pemilik skenario (filter Pemilik di panel) |
| `status` | | `draf` atau `siap` (bawaan). Status `Ada kegagalan` dihitung dari jalan terakhir |
| `alur` | | `{ "jenis": "lurus" }` atau `{ "jenis": "belok", "dari": "<slug alur lurus>", "langkah": 14 }`. Lihat [Grup dan alur](#grup-dan-alur) |
| `estimasi` | ya | `"<n> menit"` |
| `persona` | ya | `[{ "siapa": "mbl.storekeeper", "peran": "…" }]`: **semua** persona yang terlibat, termasuk yang hanya lewat API |
| `data` | ya | Uraian data yang disiapkan (untuk ringkasan) |
| `setelan` | ya | Setelan yang diubah skenario; `[]` bila tidak ada |
| `setelanMenetap` | | Alasan bila setelan sengaja tidak dikembalikan |
| `prasyarat`, `catatan` | ya | Daftar teks, boleh kosong |
| `pengecualian` | | `[{ "aturan": "db-lewat-api", "alasan": "…" }]`, wajib bila memakai aksi pustaka yang menyentuh DB |
| `siapkan` | ya | Aksi API sebelum putar (lihat di bawah); boleh `[]` |
| `langkah` | ya | Minimal satu langkah |
| `bersihkan` | | Aksi API yang selalu berjalan di akhir, juga saat gagal atau dihentikan |
| `pemeriksaan` | | `{ "nonaktif": ["approval-yatim"], "alasan": "…" }`: mematikan invarian DB tertentu untuk skenario ini (id dari [PEMERIKSAAN.md](PEMERIKSAAN.md)); `alasan` wajib (min. 20 huruf) |
| `pemeriksaanUi` | | `{ "nonaktif": ["radius-menyimpang"], "abaikanHalaman": ["/tires/used"], "alasan": "…" }`: mematikan aturan Pemeriksaan UI (statis `check:design` atau DOM) dan/atau melewati halaman (awalan pathname) untuk skenario ini ([PEMERIKSAAN.md](PEMERIKSAAN.md), bagian UI); `alasan` wajib (min. 20 huruf) bila ada yang diisi |

Persona yang dikenal: `mbl.superintendent` (Bagus), `mbl.plant-superintendent` (Andi), `mbl.planner` (Putri), `mbl.foreman` (Fajar), `mbl.foreman.beta` (Bima), `mbl.supervisor` (Surya), `mbl.mechanic` (Made), `mbl.storekeeper` (Wati), `mbl.purchasing` (Purnomo), `mbl.dispatcher` (Dedi), `mbl.mcr` (Mira), `mbl.driver` (Doni); tenant bengkel Demo: `demo.client` (Demo Client, admin bengkel), `demo.engineer` (Sari), `demo.mechanic` (Budi). Sumber: `src/core/personas.ts`.

**Persona dua tenant.** Awalan persona = slug tenant, jadi satu skenario boleh memakai persona lebih dari satu tenant (skenario lintas tenant, mis. grup `bengkel-terhubung`): `mbl.*` mengikuti `TENANT_SLUG` (bawaan `mbl`, klien), sedangkan `demo.client` (Owner, nama tampil "Demo Client"), `demo.engineer` (Sari) dan `demo.mechanic` (Budi, peran Technician tanpa akses halaman WO) adalah anggota tenant bengkel `demo` (Demo Fleet Co.). Login dan impersonasi dilakukan per tenant dengan sesi admin yang sama (`slugPersona` di `src/core/lib.ts`); daftar anggota tiap tenant disimpan per server API. Pagar "satu tenant = satu pemutar" tetap memakai kunci tenant utama (`TENANT_SLUG`), dan setiap skenario lintas tenant memakai persona tenant utama, jadi tidak ada dua jalan di slot yang sama bersamaan.

**Persona berponsel.** Doni (`mbl.driver`) dan Made (`mbl.mechanic`) bekerja dari ponsel: begitu jendela berganti ke persona ini, viewport berubah ke 390×844 (CSS px, tidak ikut skala Tampilan), lalu kembali ke ukuran laptop saat berganti ke persona lain. Selector untuk langkah mereka harus berlaku di tata letak ponsel. Daftarnya `PERSONA_PONSEL` di `src/core/personas.ts`.

## Langkah

| Field | Wajib | Isi |
|---|---|---|
| `id` | ya | kebab-case, unik dalam skenario |
| `judul` | ya | Kalimat aktif: siapa melakukan apa |
| `deskripsi` | | Paragraf penjelasan untuk kartu deskripsi runner dan Ringkasan: apa yang dilakukan dan dibuktikan |
| `harusTerlihat` | ya | Yang harus terlihat di layar setelah langkah (tampil besar di panel). Ini teks untuk penonton; pemeriksaan otomatisnya ditulis sebagai aksi `pastikanTerlihat` |
| `sebagai` | | Persona jendela untuk langkah ini. Bila berbeda dari langkah sebelumnya, runner berganti akun di jendela yang sama (banner "Ganti akun") |
| `membuktikan` | | Kriteria tiket yang dibuktikan langkah ini: `["FMS-266#3", "FMS-262#1"]`, format `<KEY>#<nomor>`, nomor = urutan kriteria (mulai 1) di `verifikasi` pada `kerja/<KEY>/kerja.json`. `check:scenarios` memperingatkan bila KEY tidak ada di `tiket` skenario, dan gagal bila nomor melebihi jumlah kriteria (bila kerja.json ada; folder kerja bisa diarahkan dengan `RUNNER_KERJA_DIR`). Ikut tercatat di `result.json` per langkah |
| `diBelakangLayar` | | `true` bila inti langkah terjadi lewat API |
| `capai` | | Aksi API yang membawa data ke awal langkah ini, supaya panel bisa **mulai dari langkah ini**. `[]` = data `siapkan` sudah cukup. Tanpa `capai`, langkah hanya bisa dimulai dengan data jalan yang berhenti tepat sebelumnya |
| `aksi` | ya | Daftar aksi, dijalankan berurutan |
| `cek` | | Pemeriksaan UI terstruktur sesudah aksi: tiap butir tepat satu dari `terlihat`, `tidakTerlihat`, atau `nilai` (+ `diharapkan`: teks sama persis tanpa beda huruf/spasi, atau `"/regex/"`); opsional `id` (`"5.2"`), `judul`, `lunak`, `batas`. Gagal = langkah gagal, kecuali `lunak` |
| `pernyataanData` | | Pernyataan data di snapshot DB baca-saja sesudah langkah, dibatasi `company_id` tenant: `{ "judul", "tabel", "cocok": { kolom: nilai/placeholder }, "kolom" + "diharapkan" }` atau `{ …, "jumlah": n }`. Tampil di Laporan › Transaksi database |

Aksi `pastikanTerlihat` / `pastikanTidakTerlihat` / `pastikanNonaktif` di `aksi` ikut tercatat sebagai cek UI (nomor `n.k`).
"Harus terlihat" tanpa cek otomatis tampil sebagai *tidak diperiksa otomatis* dan tidak dihitung di UI x/y laporan.

Tiap langkah membuka sendiri halaman yang dipakainya (`buka`), supaya bisa diputar mulai dari langkah itu.

## Aksi

Satu aksi = satu objek; jenisnya ditentukan kuncinya. Semua aksi layar melewati gerbang jeda, satu aksi, kecepatan, dan hentikan.

| Aksi | Bentuk | Keterangan |
|---|---|---|
| `buka` | `{ "buka": "/rute/{data.id}" }` | Buka rute web (diawali `/`) |
| `banner` | `{ "banner": "teks", "tahan": 3000 }` | Banner bernomor `n/total` di atas halaman, lalu tahan (bawaan 4000 ms) |
| `tahan` | `{ "tahan": 2000 }` | Tahan, ikut jeda/kecepatan/headless |
| `klik` | `{ "klik": <sasaran>, "tahan"?, "opsional"?, "tangkap"? }` | Kursor, bingkai, tahan (bawaan 3000), klik. `opsional: true` = lewati bila tidak muncul dalam ±2,5 dtk (dialog konfirmasi yang kadang ada). `tangkap: { "url": "/regex/", "metode"?: "POST", "simpan": { "po_id": "id" } }` = simpan field dari respons JSON permintaan yang dipicu klik |
| `isi` | `{ "isi": <sasaran>, "nilai": "teks", "tahan"?, "opsional"? }` | Isi isian; `""` mengosongkan. `opsional` = lewati bila tidak ada atau tidak bisa diisi |
| `pilih` | `{ "pilih": <sasaran combobox>, "opsi": "Teks", "tahan"? }` | Buka combobox lalu pilih opsi. Dengan `tahan`: klik cepat tanpa tahanan panjang di daftar |
| `cari` | `{ "cari": <sasaran>, "ketik": "Fajar", "opsi": "Fajar" }` | Ketik di autocomplete, pilih opsi pertama yang memuat `opsi` |
| `tunggu` | `{ "tunggu": <sasaran>, "hilang"?, "batas"?, "opsional"? }` | Tunggu tampil (atau hilang), bawaan 15000 ms |
| `tungguUrl` | `{ "tungguUrl": "/regex/", "batas"?, "opsional"? }` | Tunggu alamat halaman cocok |
| `gulir` | `{ "gulir": <sasaran>, "opsional"? }` | Gulir sampai terlihat |
| `pastikanTerlihat` | `{ "pastikanTerlihat": "teks" \| <sasaran>, "lunak"?, "batas"? }` | Gagalkan langkah bila tidak terlihat. `lunak: true` = hanya dicatat di hasil langkah |
| `pastikanTidakTerlihat` | `{ "pastikanTidakTerlihat": "teks" \| <sasaran>, "lunak"? }` | Gagal bila masih terlihat setelah 3 dtk |
| `pastikanNonaktif` | `{ "pastikanNonaktif": <sasaran>, "lunak"? }` | Gagal bila elemen masih aktif |
| `sebagai` | `{ "sebagai": "mbl.foreman" }` | Ganti akun di tengah langkah (biasanya cukup `sebagai` di langkah) |
| `screenshot` | `{ "screenshot": "nama-kebab" }` | Screenshot tambahan ke folder jalan |
| `simpan` | `{ "simpan": "adj_id", "dariUrl": "/adjustments\\/(\\w+)/" }` atau `"dariTeks"`, `"batas"`? | Simpan grup 1 regex (atau seluruh cocokan) dari alamat atau teks halaman; dicoba ulang sampai batas (bawaan 10000 ms) selama halaman memuat |
| `dokumen` | `{ "dokumen": { "label", "nomor", "url" } }` | Tambah dokumen ke daftar "dokumen yang dibuat" di panel |
| `api` | `{ "api": "nama", ...argumen, "simpan"? }` | Aksi pustaka tanpa jendela (lewat API persona) |
| `layar` | `{ "layar": "nama", ...argumen, "simpan"? }` | Aksi pustaka di jendela (rangkaian klik/isian) |
| `siapkan` | `{ "siapkan": "nama", ...argumen, "simpan"? }` | Sama dengan `api`, khusus bagian `siapkan` |

Bagian yang boleh memuat apa: `siapkan` → `siapkan` dan `dokumen`; `capai` dan `bersihkan` → `api` dan `dokumen`; `aksi` langkah → semua kecuali `siapkan`.

## Sasaran (selector)

Sasaran berbasis peran, label, dan teks yang terlihat, dengan teks bahasa Indonesia dari `Frontend/src/shared/i18n/locales/id.json` repo v2. Tepat **satu** kunci jenis:

| Kunci | Playwright | Contoh |
|---|---|---|
| `tombol` | `getByRole('button', { name })` | `{ "tombol": "Ajukan", "persis": true }` |
| `tautan` | `getByRole('link')` | |
| `combobox` | `getByRole('combobox')` | `{ "combobox": "/^Bengkel/" }` |
| `kotakCentang` | `getByRole('checkbox')` | |
| `opsi` | `getByRole('option')` | |
| `label` | `getByLabel` | `{ "label": "Jumlah diterima" }` |
| `teks` | `getByText` | `{ "teks": "{adj_nomor}" }` |
| `placeholder` | `getByPlaceholder` | |
| `peran` (+ `nama`) | `getByRole(peran, { name })` | `{ "peran": "textbox", "nama": "/^Qty/" }` |
| `dialog` | `getByRole('dialog')`, `true` atau teks yang dimuat | `{ "dialog": "Ubah alur" }` |
| `baris` | `tr` yang memuat teks | `{ "baris": "{kampas.nama}" }` |
| `blok` | `div, li, tr` terkecil yang memuat semua teks | `{ "blok": ["Peminjam: Made", "dipinjam 2"] }` |
| `kartuPersetujuan` | kartu panel "Persetujuan" | `{ "kartuPersetujuan": true }` |

Pengubah: `dalam` (sasaran pembungkus, bisa bertingkat), `persis` (cocok persis), `ke` (indeks 0-based atau `"terakhir"`; bawaan elemen terlihat pertama, untuk `blok` yang terakhir). Hanya elemen yang terlihat yang dihitung.

**Teks:** teks biasa cocok sebagian tanpa beda huruf besar; `"/pola/flags"` adalah regex (escape `\` ganda di JSON: `"/Batas waktu \\(SLA\\)/"`).

## Data dan placeholder

- Data jalan dimulai dengan `stempel` (stempel waktu pendek, sama untuk seluruh jalan) dan `docs`.
- `"simpan": "kunci"` pada aksi pustaka menyimpan hasilnya; aksi `simpan` dan `klik … tangkap` juga menyimpan.
- Rujuk dengan `{kunci}`, `{kunci.field}`, `{kunci.daftar.0}`. String yang **hanya** berisi satu placeholder menghasilkan nilai aslinya (objek, daftar), mis. `"barang": "{wrench}"` atau `"seri": "{wrench.seri}"`; selain itu diinterpolasi sebagai teks.
- Kunci diawali huruf, jadi kuantifier regex `\\d{6}` tidak terbaca placeholder.
- `check:scenarios` menolak placeholder yang dirujuk sebelum disimpan (urutan berkas). Saat mulai dari langkah tengah, `capai` harus menyimpan ulang data yang dibutuhkan langkah itu bila data itu dibuat di langkah sebelumnya.
- Data disimpan ke `runs/<slug>/<waktu>/data.json` setelah tiap langkah, supaya jalan berikutnya bisa mulai dari langkah yang gagal.
- **Jangan menulis id dari DB tertentu** (UUID ditolak). Cari master lewat aksi pustaka (`barang`, `wo-dirilis` mencari gudang, unit, bengkel berdasar nama/kode).

## Aturan yang diperiksa otomatis

`bun run check:scenarios` dan panel menolak berkas bila: JSON tidak sah; field asing atau wajib hilang; aksi atau sasaran tidak dikenal; nama/argumen aksi pustaka salah (argumen yang memuat placeholder diperiksa ulang saat jalan); slug tidak sama dengan nama berkas atau dipakai di dua task; id langkah ganda; persona (di langkah, `sebagai`, atau argumen pustaka) belum dideklarasikan; placeholder dirujuk sebelum disimpan; UUID tertulis; `setelan` terisi tanpa `bersihkan` atau `setelanMenetap`; aksi pustaka bertanda DB dipakai tanpa `pengecualian` db-lewat-api.

## Keputusan skema (Pertanyaan terbuka 1–3)

Diambil untuk mode lokal, memilih yang paling sederhana:

1. **Jenis aksi, selector, harus terlihat, rujukan data.** Aksi = objek satu kunci dari daftar tetap di atas, ditambah tiga pintu ke pustaka (`api`, `layar`, `siapkan`). Selector = sasaran berbasis peran/label/teks, tanpa CSS; satu-satunya jalan keluar untuk DOM yang sulit adalah aksi pustaka `layar`. "Harus terlihat" ada dua: `harusTerlihat` di langkah (teks untuk penonton) dan aksi `pastikanTerlihat` (pemeriksaan). Data dirujuk dengan placeholder `{kunci.jalur}` dari nilai yang di-`simpan`.
2. **Penyiapan data.** Bagian `siapkan` berisi aksi pustaka API yang membuat data segar tiap jalan; tidak ada data tetap di JSON. Untuk mulai dari tengah, langkah membawa `capai` sendiri. Apakah server boleh membuat data di staging tiap jalan belum diputuskan (mode server belum dibangun).
3. **Langkah di belakang layar.** Langkah biasa dengan `diBelakangLayar: true`, berisi aksi `api` (persona API tanpa jendela, `sebagai` di argumen pustaka) diikuti `buka`/`banner` untuk menunjukkan hasilnya di layar.

Juga: skenario JSON tidak punya percabangan atau perulangan. Bila perlu kondisi ("klik konfirmasi bila ada"), pakai `opsional`; selebihnya tulis aksi pustaka.

## Menambah aksi pustaka

1. Tulis di `src/pustaka/<domain>.ts` dengan `api({...})` (tanpa jendela, `ctx: BaseCtx`) atau `layar({...})` (jendela, `ctx: StepCtx`): `ringkasan`, `argumen` (zod `.strict()`, pakai `.describe()` dan `.default()`), `hasil` bila mengembalikan nilai, `urai` (teks untuk "Aksi di langkah ini"), `jalankan`, dan `dokumen(hasil)` bila hasilnya mewakili baris DB yang layak diikuti Pemeriksaan (`[{ tabel, where: { id } }]`, lihat [PEMERIKSAAN.md](PEMERIKSAAN.md)).
2. Aksi `layar` memakai `ctx.k.click/fill/pick/search` dan `ctx.wait` (bukan aksi Playwright mentah atau `waitForTimeout`) supaya bisa dijeda.
3. Aksi yang menyentuh DB atau proses luar diberi `pengecualianDb: true` dan disepakati tim dulu.
4. Daftarkan di `src/pustaka/index.ts`, lalu `bun run docs:pustaka` untuk memperbarui daftar di bawah.

## Daftar aksi pustaka

Dibuat oleh `bun run docs:pustaka` dari `src/pustaka/`. Jangan diedit tangan.

<!-- pustaka:mulai -->
### `barang` (`api` / `siapkan`)

Buat barang baru dengan saldo awal di satu gudang. SKU = <kode>-<stempel>, nama = <nama> <stempel>; nomor seri = <kode>-<stempel>-<n>.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `gudang` | string | ya | Nama atau kode gudang, mis. "WH-ALPHA" |
| `kode` | string | ya |  |
| `nama` | string | ya |  |
| `jenis` | `SPAREPART` \| `CONSUMABLE` \| `TOOL` |  | bawaan `"SPAREPART"` |
| `jumlah` | number |  | Untuk barang tanpa nomor seri |
| `seri` | number |  | Banyak nomor seri (barang SERIAL) |
| `harga` | string |  | bawaan `"100000"` |

Hasil (untuk `simpan`): `{ id, sku, nama, seri: string[], gudang_id }`

### `penawaran-draf` (`api` / `siapkan`)

Siapkan draf penawaran AWAL yang kosong di Order baru (bukan Perawatan Berkala): tiket dilaporkan dan disetujui, Order dibuat tanpa pemeriksaan, lalu penawaran diterbitkan tanpa baris dan tanpa gudang.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `pelapor` | persona |  | bawaan `"mbl.mcr"` |
| `penyetuju` | persona |  | bawaan `"mbl.dispatcher"` |
| `unit` | string |  | nomor lambung, mis. "DT-014"; bawaan `"DT-014"` |
| `bengkel` | string |  | bawaan `"Workshop Site Alpha"` |
| `judul` | string | ya | judul tiket; unik per jalan, mis. memuat {stempel} |

Hasil (untuk `simpan`): `{ id, nomor, order_id, order_nomor, tiket_id }`

### `barang-ban` (`api` / `siapkan`)

Cari satu barang ban (kategori ban) di katalog lewat API, untuk kasus yang ditolak.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |

Hasil (untuk `simpan`): `{ id, sku, nama }`

### `katalog-impor` (`api` / `siapkan`)

Kumpulkan SKU katalog (suku cadang dan bahan habis pakai, tanpa alat) yang bisa diimpor ke sebuah penawaran: daftar barang dibaca lewat API, lalu disaring dengan pratinjau impor penawaran itu (hanya Siap/Diperiksa yang diambil).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `penawaran` | string | ya |  |
| `gudang` | string | ya | id gudang untuk pratinjau stok |
| `maks` | number |  | banyak SKU yang diambil; gagal bila katalog punya lebih sedikit; bawaan `150` |

Hasil (untuk `simpan`): `{ sku: string[], jumlah }`

### `tempel-impor` (`layar`)

Isi kotak "Tempel dari spreadsheet" di dialog impor penawaran dengan N baris "SKU<tab>Qty" yang dibangkitkan dari daftar SKU (berulang bila N lebih banyak dari SKU-nya).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sku` | string[] | ya | daftar SKU, mis. "{katalog.sku}" |
| `baris` | number | ya | banyak baris yang ditempel |
| `qty` | string |  | bawaan `"1"` |
| `judul` | boolean |  | sertakan baris judul "SKU<tab>Qty"; bawaan `true` |

### `unduh-berkas` (`layar`)

Klik sasaran yang memicu unduhan, tunggu unduhannya, dan gagal bila tidak ada berkas atau namanya tidak cocok.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `klik` | sasaran | ya |  |
| `nama` | string |  | teks atau "/regex/" nama berkas; bawaan `"/\\.xlsx$/"` |
| `batas` | number |  | bawaan `20000` |

Hasil (untuk `simpan`): `{ nama } nama berkas yang diunduh`

### `tambah-foto` (`layar`)

Lampirkan satu foto lewat jalur "tempel URL" di dalam sasaran (penyimpanan media lokal biasanya tidak dikonfigurasi).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `dalam` | sasaran | ya |  |
| `nama` | string |  | nama foto contoh (URL contoh dibuat dari nama); bawaan `"foto"` |
| `url` | string |  | URL foto apa adanya; menggantikan nama |

### `storage-foto` (`layar`)

Tiru penyimpanan foto di browser jalan (slot lokal tanpa GCS) dan atur perilaku unggahan: normal (langsung berhasil), tahan (menggantung seperti sinyal lambat), gagal (ditolak server 400), lepas (selesaikan yang ditahan lalu kembali normal).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `mode` | `normal` \| `tahan` \| `gagal` \| `lepas` |  | bawaan `"normal"` |

### `pilih-foto` (`layar`)

Pilih satu atau beberapa foto contoh lewat pemilih file di dalam sasaran (pasang storage-foto dulu agar unggahannya diterima).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `dalam` | sasaran | ya |  |
| `jumlah` | number |  | bawaan `1` |

### `pilih-mekanik` (`layar`)

Pilih satu mekanik di multi-select "Mekanik" dalam dialog, dan pastikan tercatat.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `dalam` | sasaran | ya |  |
| `nama` | string |  | bawaan `"/Made Mekanik/"` |
| `label` | string |  | label combobox mekanik, mis. "/mekanik sesi/i" di dialog Sesi baru; bawaan `"/^Mekanik/"` |

### `mr-mandiri` (`api` / `siapkan`)

Buat MR mandiri (draf) di satu gudang dengan baris barang ber-part.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `gudang` | string | ya |  |
| `keterangan` | string | ya |  |
| `baris` | objek[] | ya |  |

Hasil (untuk `simpan`): `{ id, nomor, gudang_id, baris: string[] } (id baris MR, urut sama dengan argumen baris)`

### `ajukan-mr` (`api` / `siapkan`)

Ajukan MR bila masih draf.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `mr` | string | ya |  |

### `setujui-semua` (`api` / `siapkan`)

Setujui request approval sebuah dokumen tahap demi tahap oleh persona yang dicoba berurutan, sampai tidak menunggu lagi; gagal bila hasil akhirnya bukan Disetujui.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `dokumen` | string | ya |  |
| `id` | string | ya |  |
| `persetuju` | persona[] | ya |  |
| `pembaca` | persona |  | bawaan `"mbl.storekeeper"` |

### `serah-alat` (`api` / `siapkan`)

Serahkan baris alat MR ke satu penerima (dicari dari daftar penerima MR) beserta nomor serinya.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `mr` | string | ya |  |
| `gudang` | string | ya | id gudang |
| `penerima` | string | ya | potongan nama penerima, mis. "Made" |
| `baris` | objek[] | ya |  |

### `kembalikan-alat` (`api` / `siapkan`)

Terima kembali alat dari pinjaman terbuka pertama di satu baris MR.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `mr` | string | ya |  |
| `gudang` | string | ya |  |
| `baris` | string | ya |  |
| `seri` | string | ya |  |
| `jumlah` | number |  | bawaan `1` |

### `periksa-pinjaman` (`api` / `siapkan`)

Periksa pinjaman pertama di satu baris MR lewat API: jumlah kembali dan tidak kembali harus sama dengan yang diharapkan.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `mr` | string | ya |  |
| `baris` | string | ya |  |
| `kembali` | number | ya |  |
| `tidakKembali` | number | ya |  |

### `mr-disetujui-wo` (`api` / `siapkan`)

Cari MR berstatus Disetujui milik sebuah WO.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `wo` | string | ya |  |

Hasil (untuk `simpan`): `{ id, nomor }`

### `serah-mr-wo` (`api` / `siapkan`)

Keluarkan seluruh MR Disetujui milik WO ke seorang persona (dengan foto bukti lewat URL).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `wo` | string | ya |  |
| `gudang` | string | ya |  |
| `penerima` | persona | ya |  |

Hasil (untuk `simpan`): `{ id, nomor } MR yang dikeluarkan`

### `retur-wo` (`api` / `siapkan`)

Cari permintaan retur material milik sebuah WO (yang belum selesai diterima bila ada).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `nomorWo` | string | ya |  |

Hasil (untuk `simpan`): `{ id }`

### `wo-dirilis` (`api` / `siapkan`)

Buat WO langsung (bengkel internal) dengan baris part, lalu rilis sehingga MR awal Disetujui.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `pembuat` | persona |  | bawaan `"mbl.planner"` |
| `perilis` | persona |  | bawaan `"mbl.supervisor"` |
| `unit` | string | ya | nomor lambung atau pelat, mis. "DT-014" |
| `bengkel` | string | ya |  |
| `gudang` | string | ya | id gudang sumber |
| `baris` | objek[] | ya |  |

Hasil (untuk `simpan`): `{ id, nomor }`

### `buka-sesi` (`api` / `siapkan`)

Buka sesi kerja di WO untuk satu mekanik lalu mulai pengerjaan.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.foreman"` |
| `wo` | string | ya |  |
| `nama` | string | ya | nama sesi, mis. "Sesi 1" |
| `mekanik` | persona |  | bawaan `"mbl.mechanic"` |

### `dokumentasi-kerja` (`layar`)

Mekanik membuka WO, menekan Mulai bila perlu, mengisi catatan pengerjaan item (dan satu foto), lalu mengirim dokumentasi.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `item` | string | ya | nama barang di WO |
| `catatan` | string | ya |  |
| `foto` | string |  | nama foto contoh; tanpa ini tidak menambah foto |
| `tombol` | string |  | pola (regex) nama tombol penyelesaian item; bawaan Selesai / Perbarui dokumentasi, "^Selesaikan jasa$" untuk baris Jasa |
| `catatanLamaWajib` | boolean |  | catat di hasil langkah bila catatan awal kosong; bawaan `false` |

Hasil (untuk `simpan`): `{ catatanAwal } isi catatan sebelum diubah (kosong bila belum ada)`

### `akhiri-sesi` (`layar`)

Isi catatan serah terima, tekan Akhiri sesi, dan konfirmasi.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `catatan` | string | ya |  |

### `putuskan-sesi` (`layar`)

Isi catatan pemeriksaan sesi (dan foto), lalu Tolak sesi atau Setujui sesi.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `keputusan` | `tolak` \| `setujui` | ya |  |
| `catatan` | string | ya |  |
| `foto` | string |  |  |

### `kelompok-mulai` (`layar`)

Mekanik membuka WO, menekan Kerjakan sebagai kelompok, melihat tab Bisa dipilih / Tidak bisa dipilih, mencentang item, lalu Mulai kelompok (n); kartu "Kelompok · n item" muncul.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `item` | string[] | ya | nama barang yang dicentang |
| `mulaiSendiri` | string |  | item yang lebih dulu dimulai sendiri, supaya tab Tidak bisa dipilih berisi |

Hasil (untuk `simpan`): `{ bisa, tidak } jumlah item di tab Bisa dipilih dan Tidak bisa dipilih`

### `kelompok-jeda` (`layar`)

Tekan Jeda atau Lanjutkan di kartu kelompok, konfirmasi, lalu pastikan chip berganti (Dijeda / Sedang dikerjakan).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `aksi` | `jeda` \| `lanjutkan` | ya |  |

### `kelompok-keluarkan` (`layar`)

Tekan × pada satu anggota kelompok, konfirmasi Keluarkan; kelompok berkurang satu item.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `item` | string | ya | nama barang anggota |

### `kelompok-selesai` (`layar`)

Isi catatan dan foto kelompok (unggahan lewat pemilih file), tekan Selesai (n item), periksa ringkasan C5, lalu Selesai. Dengan tanpaPerubahan: tekan Perbarui dokumentasi apa adanya dan konfirmasi D7 Kirim ulang.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `catatan` | string |  | tanpa ini catatan tidak diubah |
| `foto` | number |  | banyak foto yang ditambahkan; bawaan `0` |
| `tanpaPerubahan` | boolean |  | kirim ulang kelompok yang ditolak apa adanya (dialog D7); bawaan `false` |

Hasil (untuk `simpan`): `{ ringkasan } teks dialog C5 atau D7`

### `kelompok-ubah` (`layar`)

Di dokumentasi kelompok yang sudah selesai: ⋮ pada satu anggota lalu Pisahkan item (D3), atau Hapus dokumentasi kelompok dengan alasan (D4), atau Bubarkan kelompok yang sedang berjalan.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `aksi` | `pisahkan` \| `hapus` \| `bubarkan` | ya |  |
| `item` | string |  | anggota yang dipisahkan (pisahkan) atau tempat tombol Hapus dokumentasi (hapus) |
| `alasan` | string |  | alasan penghapusan (aksi hapus) |

### `akhiri-sesi-kelompok` (`layar`)

Isi catatan serah terima, tekan Akhiri sesi, baca ringkasan Selesai di sesi ini / Belum selesai di dialog (judul "Akhiri sesi?" atau "Akhiri sesi dengan item belum selesai?"), lalu konfirmasi.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `catatan` | string | ya |  |
| `selesai` | number |  | jumlah item "Selesai di sesi ini" |
| `belum` | number |  | jumlah item "Belum selesai" |

Hasil (untuk `simpan`): `{ ringkasan } teks dialog Akhiri sesi`

### `putuskan-sesi-kelompok` (`layar`)

Verifikator memeriksa blok kelompok di hasil sesi, mengisi catatan pemeriksaan dan foto (unggahan lewat pemilih file, untuk jalan yang memakai storage-foto), lalu Tolak sesi atau Setujui sesi.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `wo` | string | ya |  |
| `keputusan` | `tolak` \| `setujui` | ya |  |
| `catatan` | string | ya |  |
| `foto` | number |  | banyak foto pemeriksaan; bawaan `0` |
| `kelompok` | number |  | pastikan blok "Kelompok · n item" tampil di hasil sesi |

### `alur-persetujuan` (`api` / `siapkan`)

Cari alur persetujuan berdasarkan nama; mencatat peringatan bila alur sudah punya SLA atau eskalasi.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.plant-superintendent"` |
| `nama` | string | ya |  |

Hasil (untuk `simpan`): `{ id, nama }`

### `periksa-alur-kosong` (`api` / `siapkan`)

Gagal bila alur persetujuan masih punya SLA, pengingat, atau peran eskalasi.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.plant-superintendent"` |
| `alur` | string | ya |  |

### `buka-ubah-alur` (`layar`)

Buka /config/approval-flows dan tekan Ubah pada baris alur; dialog "Ubah alur" terbuka.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `nama` | string | ya |  |

### `simpan-alur` (`layar`)

Tekan Simpan di dialog "Ubah alur", konfirmasi bila diminta, dan tunggu dialog tertutup.

### `po` (`api` / `siapkan`)

Baca Purchase Order lewat API.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.plant-superintendent"` |
| `id` | string | ya |  |

Hasil (untuk `simpan`): `{ id, nomor, status }`

### `majukan-tenggat-sla` (`api` / `siapkan`)

PENGECUALIAN DB: majukan tenggat tahap approval yang sedang berjalan untuk satu request (berdasar judul) lewat SQL, lalu jalankan pemindaian SLA backend (scripts/run-approval-sla-scan.ts). Butuh V2_BACKEND_DIR dan psql. **Wajib `pengecualian` db-lewat-api.**

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `judulRequest` | string | ya | judul request, mis. nomor PO |

### `spk-manual-order` (`api` / `siapkan`)

Buat Order SPK Manual Perawatan Berkala dari jadwal (paket PB-10K) di bengkel internal, dengan baris paket apa adanya; mencari unit dan posisi jadwal yang masih kosong lewat API.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `program` | string |  | bawaan `"PB HD465 Dump Truck"` |
| `paket` | string |  | bawaan `"PB-10K"` |
| `bengkel` | string |  | bawaan `"Workshop Site Alpha"` |
| `gudang` | string |  | bawaan `"WH-ALPHA"` |
| `oli` | objek |  | barang oli segar (aksi `spk-manual-oli`) yang menggantikan Oli Mesin katalog, jumlah tetap |

Hasil (untuk `simpan`): `{ order_id, offer_id, offer_nomor, order_nomor, unit, unit_id, gudang_id, posisi }`

### `spk-manual-mr` (`api` / `siapkan`)

Baca Material Request milik Order SPK Manual dan periksa isinya: baris yang harus ada dan yang tidak boleh ada (nama barang).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `order` | string | ya |  |
| `harusAda` | string[] |  | bawaan `[]` |
| `tidakBoleh` | string[] |  | bawaan `[]` |

Hasil (untuk `simpan`): `{ id, nomor, status, baris: string[] }`

### `spk-manual-serah` (`api` / `siapkan`)

Petugas gudang menyerahkan seluruh baris MR Order SPK Manual penuh ke penerima (lewat API).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `order` | string | ya |  |
| `gudang` | string | ya | id gudang |
| `penerima` | persona |  | bawaan `"mbl.planner"` |

Hasil (untuk `simpan`): `{ id, nomor }`

### `spk-manual-maju` (`api` / `siapkan`)

Bawa Order SPK Manual ke tingkat tertentu lewat API (untuk `capai`): campuran → diajukan → disetujui → diserah → dokumentasi (diisi dan diajukan). Tingkat yang sudah lewat dilewati.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `order` | objek | ya |  |
| `sampai` | `campuran` \| `diajukan` \| `disetujui` \| `diserah` \| `dokumentasi-draf` \| `dokumentasi` | ya |  |

### `spk-manual-tiket` (`api` / `siapkan`)

Laporkan tiket kerusakan untuk satu unit lalu setujui lewat approval tiket (di belakang layar), siap dijadikan Order SPK Manual.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.mcr"` |
| `penyetuju` | persona |  | bawaan `"mbl.dispatcher"` |
| `unit` | string |  | nomor lambung; bila kosong dipilih unit program PB tanpa Order aktif yang berstatus Aktif |
| `rusak` | boolean |  | nyatakan unit Rusak (Breakdown) sebelum tiket; bawaan `true` |
| `bengkel` | string |  | bawaan `"Workshop Site Alpha"` |
| `gudang` | string |  | bawaan `"WH-ALPHA"` |
| `judul` | string | ya |  |
| `deskripsi` | string |  | bawaan `"Disiapkan Scenario Runner untuk skenario SPK Manual."` |

Hasil (untuk `simpan`): `{ tiket_id, tiket_nomor, unit, unit_id, gudang_id, bengkel }`

### `spk-manual-order-tiket` (`api` / `siapkan`)

Siapkan Order SPK Manual dari tiket: Order dibuat lewat API (atau Order yang sudah ada diberikan lewat `order`), lalu draf penawaran kosong diterbitkan bila belum ada.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `tiket` | objek | ya |  |
| `order` | string |  | id Order yang sudah dibuat di layar |
| `backlog` | string |  | id item backlog PCM (aksi `spk-manual-backlog`): Order dibuat dari backlog oleh superintendent (Planner tak punya akses backlog) |
| `oli` | objek |  | barang oli segar (aksi `barang`) untuk baris gudang penawaran; hasilnya ikut dibawa |
| `penawaran` | boolean |  | terbitkan draf penawaran kosong bila belum ada; false = hanya Order; bawaan `true` |

Hasil (untuk `simpan`): `{ order_id, offer_id, offer_nomor, order_nomor, unit, unit_id, gudang_id, tiket_id }`

### `spk-manual-unit` (`api` / `siapkan`)

Baca status unit lewat API dan gagal bila tidak sama dengan yang diharapkan (mis. Aktif setelah dokumentasi SPK Manual disetujui).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `unit_id` | string | ya |  |
| `harus` | `ACTIVE` \| `BREAKDOWN` \| `MAINTENANCE` |  |  |

Hasil (untuk `simpan`): `{ status, unit }`

### `spk-manual-isi-oli` (`api` / `siapkan`)

Pastikan Oli Mesin 15W-40 di gudang punya batch tersedia minimal 40: bila kurang, terima barang langsung (non-PO) satu batch baru 40 liter lewat Penerimaan Barang. Layar yang ditonton tidak berubah.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.storekeeper"` |
| `gudang` | string |  | bawaan `"WH-ALPHA"` |
| `barang` | string |  | bawaan `"Oli Mesin 15W-40"` |
| `minimal` | number |  | bawaan `40` |

Hasil (untuk `simpan`): `{ tersedia, ditambah }`

### `spk-manual-batal` (`api` / `siapkan`)

Batalkan Order SPK Manual yang masih terbuka tanpa penawaran (untuk `bersihkan`), supaya unit tidak tertahan; tiket tertaut dibuka kembali. Order yang sudah tidak terbuka dibiarkan.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `order` | string | ya |  |

### `spk-manual-biaya` (`api` / `siapkan`)

Baca biaya aktual kendaraan lewat API dan gagal bila tak ada entri Sparepart dari pergerakan stok (Material Request Order manual) yang catatannya memuat teks `barang` dengan nilai tepat `sparepart`.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `unit_id` | string | ya |  |
| `barang` | string | ya | nama barang yang tercantum di catatan entri biaya |
| `sparepart` | number | ya | nilai entri (rupiah) yang harus tercatat, tepat |

Hasil (untuk `simpan`): `{ amount_rupiah, catatan }`

### `spk-manual-pagar` (`api` / `siapkan`)

Coba melawan pagar Order SPK Manual lewat API dan gagal bila ada yang lolos: minta pemeriksaan, tugaskan pemeriksaan ENTRY dan QUALITY, serta kirim ke bengkel terhubung bila tenant punya vendor.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `order` | string | ya |  |
| `unit_id` | string | ya |  |
| `mekanik` | persona |  | bawaan `"mbl.mechanic"` |

Hasil (untuk `simpan`): `{ ditolak: string[], dilewati: string[] }`

### `spk-manual-biaya-saklar` (`api` / `siapkan`)

Nyalakan atau matikan pencatatan biaya kendaraan tenant lewat admin platform, dan kembalikan keadaan semula yang dilaporkan di hasil (untuk `bersihkan`).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `aktif` | boolean | ya |  |

Hasil (untuk `simpan`): `{ sebelumnya: boolean, sekarang: boolean }`

### `spk-manual-tiket-status` (`api` / `siapkan`)

Baca status tiket lewat API dan gagal bila tidak sama dengan yang diharapkan (mis. RESOLVED setelah dokumentasi disetujui).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `tiket_id` | string | ya |  |
| `harus` | string |  |  |

Hasil (untuk `simpan`): `{ status, nomor }`

### `spk-manual-backlog` (`api` / `siapkan`)

Bawa tiket Terbuka (hasil `spk-manual-tiket`) menjadi item backlog Planned Corrective lewat jalur aslinya, semua lewat API (di belakang layar): Order dengan pemeriksaan, mekanik ditugaskan, pemeriksaan diisi dengan rekomendasi MONITOR lalu diselesaikan, dan superintendent menyetujuinya. Order dibuat dari backlog hanya sah bila sumbernya pemeriksaan MONITOR yang disetujui.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `mekanik` | persona |  | bawaan `"mbl.mechanic"` |
| `tiket` | objek | ya |  |

Hasil (untuk `simpan`): `{ id, nomor, status, order_asal }`

### `spk-manual-backlog-status` (`api` / `siapkan`)

Baca item backlog Planned Corrective satu tiket lewat API dan gagal bila statusnya tidak sama dengan yang diharapkan (mis. COMPLETED setelah dokumentasi SPK Manual disetujui).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `tiket` | objek | ya |  |
| `harus` | `BACKLOG` \| `IN_PROGRESS` \| `COMPLETED` \| `CANCELLED` |  |  |

Hasil (untuk `simpan`): `{ status, order }`

### `spk-manual-gerbang` (`api` / `siapkan`)

Pasang penyetuju pada gerbang Dokumentasi SPK Manual (FMS-262): buat mapping `MANUAL_SPK_DOCUMENTATION`/`submit` memakai alur "Approval Anggaran (Penawaran)" (penyetuju Bagus, superintendent) lalu tautkan ke langkah gerbang di Manajemen Workflow, lewat API yang sama dengan layar itu. Idempoten: bila gerbang sudah bermapping, tidak mengubah apa pun. Pasangannya `spk-manual-gerbang-cabut` di `bersihkan`.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `alur` | string |  | bawaan `"Approval Anggaran (Penawaran)"` |

Hasil (untuk `simpan`): `{ dibuat }  (id mapping yang dibuat; kosong bila gerbang sudah bermapping)`

### `spk-manual-gerbang-cabut` (`api` / `siapkan`)

Kembalikan gerbang Dokumentasi SPK Manual: lepas mapping dari langkah gerbang dan hapus mapping yang dibuat `spk-manual-gerbang` (untuk `bersihkan`). `dibuat` kosong = tidak berbuat apa-apa.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `dibuat` | string |  |  |

### `spk-manual-gerbang-setujui` (`api` / `siapkan`)

Setujui permintaan Dokumentasi SPK Manual milik satu Order bila ada yang menunggu (untuk `capai`); tanpa permintaan berjalan, tidak berbuat apa-apa.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `order` | string | ya |  |

### `bengkel-hubungkan` (`api` / `siapkan`)

Siapkan hubungan klien (MBL) dengan bengkel (Demo) lewat API Backoffice (idempoten): modul Bengkel Eksternal aktif di dua perusahaan dan Demo terdaftar sebagai vendor MBL. Gagal bila bengkel belum berstatus Terhubung.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `bengkel` | string |  | bawaan `"Demo Fleet Co."` |

Hasil (untuk `simpan`): `{ bengkel_id, bengkel }`

### `bengkel-tiket` (`api` / `siapkan`)

Buat unit baru (jenis DT-014) di tenant klien, laporkan tiketnya, lalu setujui (di belakang layar), siap dijadikan Order untuk bengkel terhubung.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.mcr"` |
| `penyetuju` | persona |  | bawaan `"mbl.dispatcher"` |
| `judul` | string | ya |  |
| `deskripsi` | string |  | bawaan `"Disiapkan Scenario Runner untuk skenario bengkel."` |
| `unit` | string |  | nomor lambung unit yang sudah ada; kosong = buat unit baru SVM-<stempel> |

Hasil (untuk `simpan`): `{ tiket_id, tiket_nomor, unit, unit_id }`

### `bengkel-terima` (`api` / `siapkan`)

PENGECUALIAN DB (pengganti intake sisi bengkel yang belum ada di v2): buat Order di tenant bengkel yang ditautkan ke Order klien, balas kiriman dengan Diterima, dan antar event. Butuh folder Backend slot. **Wajib `pengecualian` db-lewat-api.**

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `order` | string | ya | id Order klien |
| `bengkel` | string |  | bawaan `"Demo Fleet Co."` |

Hasil (untuk `simpan`): `{ bengkel_order_id, bengkel_order_nomor }`

### `bengkel-antar` (`api` / `siapkan`)

PENGECUALIAN DB (pengganti worker yang tidak menyala di slot): antar semua event lintas tenant yang tertunda dan, dengan `sapu`, sapu status serta progres WO bengkel eksternal ke penawaran klien. Butuh folder Backend slot. **Wajib `pengecualian` db-lewat-api.**

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sapu` | boolean |  | bawaan `false` |

Hasil (untuk `simpan`): `{ diproses, tertahan }`

### `bengkel-penawaran` (`api` / `siapkan`)

Bengkel menyusun draf penawaran kelas Klien (baris Jasa) untuk Order bengkel; dengan `kirim` langsung dikirim ke klien (pra-cek deposit bengkel berlaku).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"demo.client"` |
| `order` | string | ya | id Order bengkel |
| `baris` | objek[] | ya |  |
| `catatan` | string |  | bawaan `"Penawaran bengkel untuk klien"` |
| `kirim` | boolean |  | bawaan `false` |

Hasil (untuk `simpan`): `{ id, nomor, status, total }`

### `bengkel-proyeksi` (`api` / `siapkan`)

Baca penawaran bengkel di Order klien (salinan baca-saja). Dengan `harusStatus`/`harusWo`/`bisaVerifikasi` gagal bila belum sesuai; `tunggu` mengulang sampai sesuai (maks ± 30 dtk).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `order` | string | ya | id Order klien |
| `harusStatus` | string |  | status penawaran, mis. SUBMITTED / APPROVED |
| `harusWo` | boolean |  | nomor WO bengkel sudah sampai |
| `harusStatusWo` | string |  | status WO bengkel yang diproyeksikan |
| `harusProgres` | boolean |  | progres per item sudah sampai |
| `bisaVerifikasi` | boolean |  |  |
| `sapu` | boolean |  | sapu + antar event sebelum membaca; bawaan `false` |

Hasil (untuk `simpan`): `{ id, status, wo, spk, status_wo, bisa_verifikasi, progres_item }`

### `bengkel-wo` (`api` / `siapkan`)

Baca WO bengkel yang terbit dari penawaran yang disetujui klien (milik Order bengkel); mengulang sebentar bila event belum diantar.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"demo.client"` |
| `order` | string | ya | id Order bengkel |
| `harusStatus` | string |  | status WO yang diharapkan, mis. COMPLETED |

Hasil (untuk `simpan`): `{ id, nomor, spk, status, billing }`

### `bengkel-order` (`api` / `siapkan`)

Klien membuat Order dari tiket dan memilih bengkel terhubung lewat API (setara dialog Buat Order); kiriman ke bengkel terbit otomatis. Untuk membawa data ke awal langkah (`capai`).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `tiket` | string | ya | id tiket yang sudah disetujui |
| `bengkel` | string |  | bawaan `"Demo Fleet Co."` |

Hasil (untuk `simpan`): `{ id, nomor }`

### `bengkel-keputusan` (`api` / `siapkan`)

Klien memutuskan penawaran bengkel di Order klien lewat API: `terima`, atau `tolak` dengan catatan wajib (setara tombol Terima / Tolak).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `order` | string | ya | id Order klien |
| `keputusan` | `terima` \| `tolak` | ya |  |
| `catatan` | string |  |  |

Hasil (untuk `simpan`): `{ id, status }`

### `bengkel-kerja` (`api` / `siapkan`)

Bengkel mengerjakan WO lewat API (setara layar WO): buka sesi untuk mekanik, mulai, dokumentasikan semua item (catatan + satu foto), dan bila `akhiri` akhiri sesi dengan catatan serah terima.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"demo.client"` |
| `mekanik` | persona |  | bawaan `"demo.mechanic"` |
| `wo` | string | ya |  |
| `akhiri` | boolean |  | bawaan `false` |

Hasil (untuk `simpan`): `{ status }`

### `bengkel-verifikasi` (`api` / `siapkan`)

Klien memverifikasi hasil pekerjaan bengkel di penawaran proyeksi lewat API, atau menolaknya dengan catatan wajib (`tolak`).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `order` | string | ya | id Order klien |
| `tolak` | string |  | catatan penolakan; kosong = verifikasi |

Hasil (untuk `simpan`): `{ status }`

### `bengkel-batal` (`api` / `siapkan`)

Klien membatalkan Order eksternal lewat API (aturan server FMS-253). Dengan `harusDitolak` aksi justru wajib ditolak server dan pesan galatnya dikembalikan; tanpa itu pembatalan wajib berhasil.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `order` | string | ya | id Order klien |
| `alasan` | string |  | bawaan `"Dibatalkan oleh skenario"` |
| `harusDitolak` | boolean |  | bawaan `false` |
| `pesanHarusMemuat` | string |  | potongan pesan galat yang diharapkan |
| `tarikPenawaran` | boolean |  | batalkan dulu penawaran klien sendiri yang masih berjalan (mis. Order PB); bawaan `false` |

Hasil (untuk `simpan`): `{ status, pesan }`

### `bengkel-titik-pb` (`api` / `siapkan`)

Cari satu titik jadwal Perawatan Berkala milik klien yang belum punya Order (prioritas Terlambat) dan kembalikan kunci rutenya, supaya halaman Buat Order Perawatan Berkala bisa dibuka langsung.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |

Hasil (untuk `simpan`): `{ due_key, unit, paket, status }`

### `tiket` (`api` / `siapkan`)

Laporkan tiket kerusakan baru untuk satu unit (dengan satu foto lewat URL).

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.mcr"` |
| `unit` | string | ya |  |
| `judul` | string | ya |  |
| `deskripsi` | string | ya |  |
| `lokasi` | string |  | bawaan `"Workshop Site Alpha"` |

Hasil (untuk `simpan`): `{ id, nomor, status }`

### `order` (`api` / `siapkan`)

Baca Order lewat API.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `id` | string | ya |  |

Hasil (untuk `simpan`): `{ id, nomor }`

### `pemeriksaan-order` (`api` / `siapkan`)

Cari pemeriksaan (DGN) Order yang tidak dibatalkan, selain id tertentu bila diisi.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.planner"` |
| `order` | string | ya |  |
| `selain` | string |  |  |

Hasil (untuk `simpan`): `{ id, nomor, status }`

### `isi-pemeriksaan` (`layar`)

Mekanik membuka pemeriksaan dari daftar, mulai inspeksi, mengisi odometer, perlu perbaikan, temuan, satu RPL jasa "Servis rem" (atau satu RPL part bila `part` diisi), menyimpan, lalu Submit.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `nomor` | string | ya | nomor DGN |
| `odometer` | string | ya |  |
| `temuan` | string | ya |  |
| `part` | objek |  | RPL part dari master barang (hasil siapkan barang); tanpa ini RPL jasa |

### `lapor-tiket` (`layar`)

Pelapor (driver) mengisi formulir Tiket Baru: kendaraan, lokasi, odometer (meter terakhir unit + selisih), satu laporan kendaraan dengan keluhan, deskripsi, dan satu foto, lalu Kirim tiket.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `unit` | string | ya | nomor lambung, mis. "DT-014" |
| `keluhan` | string | ya | judul keluhan; unik per jalan, mis. memuat {stempel} |
| `deskripsi` | string | ya |  |
| `lokasi` | string |  | bawaan `"Workshop Site Alpha"` |
| `tambahKm` | number |  | odometer = meter terakhir unit + tambahKm; bawaan `25` |
| `foto` | string |  | bawaan `"rem"` |

Hasil (untuk `simpan`): `{ id, nomor } tiket yang terbit`

### `zona-waktu` (`api` / `siapkan`)

Baca setelan zona waktu perusahaan.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |

Hasil (untuk `simpan`): `{ default_time_zone, confirmation_status, configuration_version }`

### `konfirmasi-zona-waktu` (`api` / `siapkan`)

Konfirmasi zona waktu perusahaan bila belum terkonfirmasi; gagal bila sesudahnya belum CONFIRMED.

| Argumen | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `sebagai` | persona |  | bawaan `"mbl.superintendent"` |
| `zona` | string |  | bawaan `"Asia/Jakarta"` |

Hasil (untuk `simpan`): `{ default_time_zone, confirmation_status }`

<!-- pustaka:akhir -->
