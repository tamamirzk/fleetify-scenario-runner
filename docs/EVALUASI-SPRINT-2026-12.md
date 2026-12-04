# Evaluasi alur Kerja + skenario — sprint Alamui/SVM (1–4 Des 2026)

Catatan kekurangan yang muncul saat mengerjakan FMS-241..271, BUG-6, dan BUG-7 lewat Scenario Runner.
Tiap butir: apa yang terjadi → dampaknya → usulan perbaikan. Urutan = prioritas.

## A. Lingkup dan kepemilikan tiket

### A1. Tidak ada cek "siapa yang sudah mengerjakan" sebelum tiket diambil
- **Terjadi:** seluruh SVM (FMS-241..255) dikerjakan AI, ternyata Ken sudah mengerjakan Bengkel Terhubung; saklar SPK Manual per tenant juga sudah disiapkan Ken.
- **Dampak:** dobel kerja satu epik penuh; branch integrasi harus dipecah (SVM diarsipkan ke `feat/svm-bengkel-terhubung`, Alamui dipindah ke `feat/integrasi-alamui`); FMS-270 ikut tertinggal karena bergantung pada SVM versi kita.
- **Usulan:** langkah wajib di `kerja baru`: tanya/cek assignee Qolab + `git branch -r` + MR terbuka yang menyebut kata kunci tiket. Bila ada jejak orang lain → berhenti dan tanya Tams.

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
