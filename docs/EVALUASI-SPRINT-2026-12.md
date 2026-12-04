# Evaluasi alur Kerja + skenario — sprint Alamui/SVM (1–4 Des 2026)

Catatan kekurangan yang muncul saat mengerjakan FMS-241..271, BUG-6, dan BUG-7 lewat Scenario Runner.
Tiap butir: apa yang terjadi → dampaknya → usulan perbaikan. Urutan = prioritas.

## A. Lingkup dan kepemilikan tiket

### A1. Tidak ada cek "siapa yang sudah mengerjakan" sebelum tiket diambil
- **Terjadi:** seluruh SVM (FMS-241..255) dikerjakan AI, ternyata Ken sudah mengerjakan Bengkel Terhubung; saklar SPK Manual per tenant juga sudah disiapkan Ken.
- **Dampak:** dobel kerja satu epik penuh; branch integrasi harus dipecah (SVM diarsipkan ke `feat/svm-bengkel-terhubung`, Alamui dipindah ke `feat/integrasi-alamui`); FMS-270 ikut tertinggal karena bergantung pada SVM versi kita.
- **Penyebab (koreksi Tams 4 Des):** Ken tidak memperhatikan board tugas — bukan kekurangan alur kita.
- **Biaya:** ±$65 (setara API) untuk 14 tiket SVM yang lalu diarsipkan — lihat F.
- **Usulan (prioritas diturunkan):** tetap sebagai pengaman murah di `kerja baru`: cek assignee Qolab + `git branch -r` + MR terbuka yang menyebut kata kunci tiket. Bila ada jejak orang lain → berhenti dan tanya Tams.

### A2. Keputusan AI tidak pernah dikonfirmasi
- **Terjadi:** semua keputusan FMS-241..254 tercatat `oleh: ai`; beberapa adalah aturan bisnis (verifikasi tanpa approval engine, definisi "sudah sepakat" untuk batal, PB ke vendor hanya Proses Fleetify — konfirmasi Rafli belum ada).
- **Dampak:** asumsi bisnis tampak seperti fakta di skenario; baru ketahuan saat Tams bertanya.
- **Usulan:** bedakan `keputusan teknis` vs `asumsi bisnis` di kerja.json; asumsi bisnis wajib masuk daftar ◆B dan ditampilkan di panel sebagai "menunggu konfirmasi".

### A3. Bagian kriteria terima yang tidak dibuat tidak terlihat
- **Terjadi:** FMS-243 meminta menu "Order Eksternal"; AI memutuskan tidak membuatnya. Tidak tampak di ringkasan tiket.
- **Usulan:** verifikasi per kriteria harus berstatus `lulus / tidak dibuat / menyimpang`, dan yang bukan `lulus` muncul di ringkasan dan deskripsi MR.

### A4. Catatan keputusan basi
- **Terjadi:** FMS-248 ("tombol verifikasi klien di luar cakupan") dan FMS-245 ("anggap Order sudah ada di tenant bengkel") sudah dikerjakan tiket lain tapi catatannya tidak diperbarui.
- **Usulan:** saat tiket B menutup asumsi tiket A, sesi B menambahkan keputusan "menggantikan A#n" di kerja.json A.

### A5. Sesi berhenti di perbaikan minimal
- **Terjadi:** BUG-7 pertama hanya memperbaiki gejala; Tams harus meminta poin 1–4 (cek sebelum dialog, tanda baris, pesan jelas, tes).
- **Usulan:** templat fase rancang memuat daftar "lengkap = gejala + pencegahan + pesan ke pengguna + tes"; keputusan untuk melewatkan salah satunya harus ditanyakan.

## B. Branch dan integrasi

### B1. Branch tiket dibuat dari branch integrasi
- **Terjadi:** feat/fms-263..270 dan fix/bug-6 membawa 4–40 commit SVM; BUG-7 awalnya juga dari integrasi padahal mau langsung di-push.
- **Dampak:** tidak bisa MR per tiket tanpa cherry-pick; pemisahan SVM butuh cherry-pick manual + resolve konflik.
- **Usulan:** basis default `origin/development`; integrasi hanya tujuan merge, tidak pernah basis. Bila tiket bergantung pada tiket lain, catat dependensinya secara eksplisit.

### B2. Konflik berulang di berkas hasil generate dan i18n
- **Terjadi:** setiap merge ke integrasi konflik di `Frontend/openapi.json` dan 6 berkas locale.
- **Usulan:** skrip `kerja integrasi` menyelesaikan otomatis: locale = gabung kunci dua sisi + validasi JSON; openapi = export ulang + gen:client + typecheck.

### B3. Auto-integrasi gagal → slot tiket jadi kosong
- **Terjadi:** merge otomatis BUG-7 konflik, slot diset `null`, `worktreeKerja` jatuh ke slot 3; sesi bingung worktree dan berhenti dua kali.
- **Usulan:** gagal integrasi tidak boleh mengubah `slot`/`worktree` tiket; cukup tandai `integrasi: konflik`.

### B4. Worktree sementara tidak siap pakai
- **Terjadi:** worktree baru tidak punya `.env`, Prisma client belum di-generate → typecheck dan export openapi gagal dengan pesan menyesatkan (OOM, `no exported member PrismaClient`).
- **Usulan:** satu perintah `kerja siapkan-worktree` (salin .env, install, prisma generate).

## C. Skenario

### C1. Skenario menambal fitur yang belum ada tanpa terlihat
- **Terjadi:** langkah "Admin bengkel menerima permintaan" memakai `bengkel-terima` (tulis langsung ke DB) karena intake sisi bengkel belum ada di v2. Skenario lulus 12/12.
- **Dampak:** penonton mengira fitur lengkap.
- **Usulan:** aksi `PENGECUALIAN DB` diberi banner wajib "TIRUAN — fitur belum ada" di layar, dan dihitung terpisah di laporan (bukan "lulus").
- **Akar masalah lebih luas (Tams 4 Des):** tidak terlihat di mana skenario membuktikan bahwa tiket A selesai bila satu skenario mewakili beberapa tiket. Skenario hanya punya `"tiket": [...]` di tingkat skenario ([spk-manual-lurus.json:9](../scenarios/spk-manual/spk-manual-lurus.json#L9)), tanpa pemetaan langkah ↔ kriteria.
- **Usulan inti:** tiap langkah diberi `"membuktikan": ["FMS-266#3"]`. Satu field ini menghidupkan peta jalur tiket (halaman tonton), matriks tiket ↔ bukti (halaman modul), dan tabel kriteria → bukti (halaman kerja); sekaligus menutup A3 (kriteria tanpa bukti jadi terlihat).

### C2. Data uji tidak mewakili bentuk tenant sebenarnya
- **Terjadi:** tenant bengkel = Demo Fleet Co. dengan semua modul armada aktif, jadi menunya sama dengan perusahaan armada.
- **Usulan:** persona/tenant per peran bisnis (klien, bengkel) dengan paket modul yang realistis, disiapkan di `siapkan`.

### C3. Konfigurasi sementara menyembunyikan perilaku default
- **Terjadi:** `spk-manual-lurus` memasang mapping gerbang dokumentasi sementara; perilaku produksi tanpa mapping (lolos otomatis) tidak pernah diperlihatkan.
- **Usulan:** tiap skenario dengan konfigurasi sementara punya pasangan skenario/langkah "tanpa konfigurasi".

### C4. Sisa data dari run yang dibatalkan bocor ke skenario lain
- **Terjadi:** run `spk-manual-lurus` yang dihentikan meninggalkan mapping gerbang; `spk-manual-insidentil` gagal di langkah 6.
- **Sudah ditambal:** aksi `spk-manual-gerbang-lepas` (ff82f13). **Usulan umum:** `bersihkan` juga dijalankan saat run dihentikan/gagal, bukan hanya saat selesai.

### C5. Skenario rapuh terhadap perubahan UI dari development
- **Terjadi:** Kotak Masuk berubah jadi dialog "Ringkasan persetujuan"; langkah 2 insidentil-lurus rusak.
- **Usulan:** setelah merge `origin/development`, jalankan ulang semua skenario `siap` secara otomatis dan laporkan yang rusak.

### C6. Dampak lintas alur tidak terdeteksi
- **Terjadi:** pengaturan "Tiket diterima/ditolak" di tab SPK Manual (FMS-263) ikut mengubah Insidentil dan Ban; ketahuan karena Tams bertanya.
- **Usulan:** perubahan pada segmen bersama di `nodeCatalog` memicu daftar skenario alur lain yang memakai segmen itu.

### C7. Uji isolasi tenant belum ada
- FMS-255 masih tertunda. Skenario lintas tenant tidak memeriksa bahwa tenant lain *tidak* melihat data.

## D. Panel dan lingkungan

### D1. Kunci tenant tidak terlihat
- **Terjadi:** run panel yang dijeda memegang kunci tenant MBL; run CLI ditolak, dan AI salah mengira pid panel adalah pid run (menunggu tanpa ujung).
- **Usulan:** pesan tolak menyebut "dijeda di langkah N" dan cara melanjutkan/menghentikan; simpan pid run sendiri, bukan pid panel.

### D2. Lingkungan mati memberi galat menyesatkan
- **Terjadi:** Colima/authentik mati → login owner timeout `uidField`.
- **Usulan:** pra-cek docker/authentik/DB sebelum run, dengan pesan "authentik :9000 tidak hidup".

### D3. Gerbang lambat dan gagal di akhir karena format
- **Terjadi:** gerbang fokus 28 menit; gagal karena biome format.
- **Usulan:** jalankan `biome check --write` otomatis sebelum gerbang.

### D4. Penyebab gagal tidak dibaca sebelum disimpulkan
- **Terjadi:** saat evaluasi 4 Des AI menyimpulkan "4 skenario gagal karena Authentik mati" tanpa membuka galatnya. Galat asli `spk-manual-planned-corrective`: `HTTP 400 VALIDATION_ERROR "Odometer harus berupa angka"` (`odometer_at` dikirim string) — bug data penyiapan skenario. Tiga lainnya belum dicek.
- **Usulan:** halaman skenario menampilkan alasan gagal apa adanya dari `result.json`; pra-cek lingkungan (D2) yang memberi label "gagal karena lingkungan", bukan tebakan.

## E. Redesain panel (hasil diskusi 4 Des)

Prinsip: **panel hanya untuk memantau** — semua aksi dijalankan AI, koordinasi lewat chat Claude Code. Tombol aksi di panel dihapus.
Mockup interaktif (5 artboard): https://claude.ai/artifact/Bcdu1RPM76t9QCwQHgm7yk — isi mockup sebagian besar contoh; data asli ditandai di tiap bagian.

### E1. Tugas saya
1. Sidebar detail tiket Qolab tidak muncul setelah tiket diambil. [LOW]
2. Memindahkan kartu di board ikut memindahkan status di Qolab (dengan konfirmasi, karena mengubah data Qolab). [LOW]
3. Kartu kerja lokal digabung ke board yang sama sesuai statusnya, warna berbeda (abu/putih) = tidak ada di Qolab.
4. Mekanisme sprint (batas tanggal) — sekaligus dasar laporan biaya per sprint (F).

### E2. Halaman kerja (`#/kerja/<KEY>`)
- Masalah sekarang: ±4600px, isi berulang (Penyelesaian 2×, risiko 2×), ±10 tombol yang tidak dipakai, bukti terpisah dari kriteria, tab Data hanya "= sama" tanpa penilaian.
- Susunan baru: bar atas (tahap 1–6 + status: AI bekerja / menunggu kamu / selesai + biaya token) · panel kiri = **isi tahap saat ini** (Ringkasan tiket selalu di atas) · panel kanan = **terminal sesi Claude Code** (baca-saja, dari transkrip `.jsonl`) · tahap lampau dan log AI dilipat.
- Per tahap: 1 cek kepemilikan + basis branch · 2 bagian v2 tersentuh + asumsi bisnis yang menunggu · 3 progres rencana + temuan · 4 tabel **kriteria → bukti** (✓ / ◆ tiruan / ⊘ tidak dibuat / ✗) · 5 gerbang CI + dokumentasi · 6 ringkasan + biaya per tahap.
- Query di tab Data diberi `harapan` yang bisa dinilai mesin (mis. `sesudah = 0`) dan tautan ke kriteria, supaya hasilnya lulus/gagal, bukan sekadar "berubah/sama".

### E3. Workspace
- Masalah sekarang: data basi (antrean memuat tiket yang sudah tergabung/diarsipkan; slot 2 memegang branch SVM yatim tapi tertulis "kosong"; integrasi masih berisi SVM), 24 baris "✓ tergabung" menenggelamkan yang penting, peringatan lingkungan kecil.
- Susunan baru: pita kesehatan lingkungan · **monitor perangkat ala Activity Monitor** (CPU, tekanan memori, memori per slot, disk; dari `vm_stat`/`sysctl`/`df` + proses tiap slot) · **3 kolom slot paralel** (tiket, batang tahap, status, pertanyaan yang menunggu, terminal Claude Code mengisi sisa tinggi) · strip integrasi + antrean bersih.
- **Tindakan nyata terpisah:** integrasi `feat/integrasi-2026-12-01` masih berisi SVM dan slot 2 memegang `feat/fms-249` — perlu dibereskan terlepas dari redesain.

### E4. Skenario — pola YouTube
- Masalah sekarang: label "SIAP" (status penulisan) bersanding dengan "ADA KEGAGALAN" (hasil run); 10/21 belum pernah dijalankan tanpa peringatan; alasan gagal tidak tampil; tidak ada tanda basi; chip tiket menumpuk (9 chip di satu kartu); struktur cabang ("belok di langkah N") tersembunyi.
- **Galeri** (pengganti daftar): kartu per skenario dikelompokkan per modul; thumbnail + badge satu status hasil (lulus/gagal/basi/belum) + bilah chapters berwarna per langkah; pencarian + saringan.
- **Halaman tonton:** pemutar (slideshow screenshot per langkah; video Playwright `recordVideo` menyusul) · **rincian langkah** bertab Aksi / API / Database / Pemeriksaan / **Galat v2** · **peta jalur tiket** (baris berwarna per tiket, titik bernomor = kriteria dibuktikan di langkah itu, kolom aktif menyorot langkah yang ditonton) · klik kode tiket → dialog ringkasan tiket (kriteria + bukti/“tidak ada bukti”).
- **Halaman modul:** pohon alur (alur lurus = batang, cabang menempel di langkah beloknya) + matriks tiket ↔ bukti.
- Data per langkah **sudah ada** di `result.json` (aksi + durasi, request tulis, cek layar, perubahan baris DB per tabel). Yang perlu ditambah:
  1. `membuktikan` per langkah (C1).
  2. **Galat v2 per langkah:** isi respons API ≥400 (sekarang hanya method/path/status), `page.on('console'|'pageerror')`, log Backend per slot ke file (dicocokkan via request ID bila v2 mengirimnya — belum dicek). Tombol "Salin untuk chat" membungkus semuanya jadi satu blok.
  3. Query/transaksi DB: sekarang hanya baris dokumen yang dipantau (mis. `material_requests`), belum semua tabel tersentuh (mis. `warehouse_stock_movements`) dan belum ada SQL mentah (perlu log query Prisma per langkah).
  4. Galat saat tahap *siapkan* belum terstruktur (hanya string).

## F. Biaya token sprint 1–4 Des

Dihitung dari transkrip `~/.claude/projects/-Users-tammyrzk-work-fleetify-scenario-runner/` (28 sesi, ±615 jt token). Harga setara API (Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, cache read $0,20/$0,10, cache write 1 jam dianggap 2× input) — **bukan tagihan**; dengan langganan, anggap ukuran beban kerja.

| Kelompok | ≈ USD | Porsi |
|---|---|---|
| Chat/koordinasi (1 sesi hidup 1–4 Des $94 + lainnya) | 102 | 49% |
| SVM FMS-241..254 — terbuang (diarsipkan) | 65 | 31% |
| Alamui FMS-262..270 (9 tiket, rata-rata $3,9) | 35 | 17% |
| BUG-6, BUG-7 | 6,5 | 3% |
| **Total** | **≈ 210** | |

- Per jenis token: cache read $103, cache write $73, output $34 — biaya didominasi **membaca ulang konteks**, bukan menulis.
- 1 Des ≈ 80% biaya (23 sesi fase paralel + chat).

**Operasional runner tidak boros.** Sesi fase per tiket $1–10 (median 164 giliran AI). Konteks habis untuk membaca kode v2 (Read+Grep ±70%, memang pekerjaannya); perintah `kerja` ±10% (505 panggilan, ±20/sesi) ≈ $12/sprint; gerbang CI (biome/typecheck/test) kecil.

Perapian kecil di runner (±5% biaya fase):
1. `kerja lihat` dipanggil 65× (±2K char) — sediakan `--singkat`, atau output `lakukan`/`cek` langsung memuat status terbaru.
2. `temuan`/`putuskan`/`lakukan`/`masalah` ±260 panggilan kecil — izinkan beberapa catatan sekaligus (mis. dari JSON) agar giliran AI berkurang.
3. `cek` 70× — periksa apakah polling; bila ya, ganti dengan satu perintah yang menunggu.

Dampak besar ada di luar runner:
- **Satu topik satu sesi** untuk chat (sesi chat 3 hari = 24 tiket Alamui); subagent pembaca pakai Haiku, bukan Sonnet.
- Cek kepemilikan tiket (A1) — kerja dobel $65.
- Ramping-kan konteks awal sesi fase (cache write $73 dibayar ulang tiap sesi baru).

Catatan: tiket per sesi ditebak dari kunci yang paling sering disebut; sesi chat dipindah manual ke kelompok chat. Rencana: biaya per tiket/tahap/sprint dihitung otomatis di panel dari field `sesi` di `kerja.json`.

### Telemetri kantor (`v2/scripts/setup-otel.sh`, Aji, 1 Des)
- Opt-in: mengirim metrik Claude Code (token, biaya, model, `user.email`, `author.id`, repo) ke `fleetify-otel.up.railway.app`; isi prompt/respons tidak dikirim. Aktif hanya untuk `claude` yang dijalankan dari shell direnv di repo v2 — termasuk worktree `v2-slotN`; sesi di `scenario-runner`/`fleetify-ops`/`research` tidak terkirim.
- Setup: kredensial pribadi + hook direnv di `~/.zshrc` + baris htpasswd dikirim ke admin. **Belum diputuskan** apakah ikut.
