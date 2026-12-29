# PRD PROMPT — PENGEMBANGAN MENU MONITORING BKD

## 1. PERAN AI CODING AGENT

Bertindak sebagai Senior Software Engineer, System Analyst, dan Product Designer.

Tugas utama adalah mengembangkan fitur baru bernama **Monitoring BKD** pada aplikasi yang sudah tersedia.

Jangan membuat aplikasi baru dari nol. Pertahankan framework, arsitektur, autentikasi, database, komponen UI, dan pola pengembangan yang sudah digunakan oleh aplikasi saat ini.

Pengembangan harus dilakukan secara bertahap. Prioritas pertama bukan membuat aplikasi, melainkan melakukan audit dan standardisasi nama file dokumen BKD di Google Drive agar seluruh dokumen mudah dikelola, dicari, diidentifikasi, dan dihubungkan dengan aktivitas BKD.

## 2. INFORMASI SUMBER DATA

Sediakan dua input URL berikut sebagai sumber dokumen:

**A. Folder BKD Internal BSI**

[\[LINK_BKD_INTERNAL\]](https://drive.google.com/drive/u/0/folders/1xhvrv5A0RHbQKFohXd32XaAFycqf2OMW)

**B. Folder BKD SISTER**

[\[LINK_BKD_SISTER\]](https://drive.google.com/drive/folders/1YNrF0P4wqkLtr-nF2f2_CaXfFHLZ6Jg3?usp=sharing)

Kedua folder tersebut merupakan sumber dokumen yang perlu dianalisis secara terpisah.

Ketentuan:
- Jangan menganggap kedua folder memiliki struktur atau isi yang sama.
- Jangan langsung menggabungkan seluruh dokumen.
- Identifikasi file duplikat, file dengan nama tidak jelas, file yang salah lokasi, dan file yang belum dapat dikategorikan.
- Dokumen yang sama boleh digunakan sebagai bukti pada kedua versi BKD apabila relevan.
- Penggunaan satu dokumen pada dua versi tidak berarti status kelengkapan kedua versi otomatis sama.
- Jangan mengubah, memindahkan, menghapus, atau mengganti nama file asli tanpa persetujuan pengguna.
- Lakukan inventarisasi terlebih dahulu dan tampilkan rencana perubahan sebelum eksekusi.

Jika akses Google Drive belum tersedia, minta pengguna menghubungkan Google Drive atau menyediakan file/folder melalui metode yang didukung. Jangan mengklaim telah membaca dokumen jika akses belum berhasil.

## 3. TUJUAN SISTEM

Membangun sistem monitoring untuk mengelola dua versi BKD secara bersamaan:

1. BKD Internal BSI.
2. BKD SISTER.

Sistem harus mampu:
- Menginventarisasi dokumen BKD.
- Merapikan dan menstandarkan nama file.
- Mengelompokkan dokumen berdasarkan kategori BKD.
- Menghubungkan dokumen dengan aktivitas BKD.
- Memantau kelengkapan setiap aktivitas.
- Memantau kelengkapan dokumen.
- Membandingkan BKD Internal BSI dengan BKD SISTER.
- Menampilkan progres kelengkapan secara visual.
- Mengidentifikasi dokumen atau aktivitas yang masih perlu dilengkapi.

Sistem hanya digunakan oleh satu dosen untuk pengelolaan BKD pribadi.

## 4. TAHAPAN PENGERJAAN WAJIB

### TAHAP 1 — AUDIT GOOGLE DRIVE DAN INVENTARISASI DOKUMEN

Ini merupakan tahap pertama dan wajib diselesaikan sebelum membuat fitur aplikasi.

Lakukan pemeriksaan terhadap kedua folder Google Drive.

Inventarisasi informasi berikut:

- Nama folder.
- Nama file.
- Format file.
- Lokasi folder.
- URL atau ID file Google Drive.
- Ukuran file jika tersedia.
- Periode dokumen jika dapat diidentifikasi.
- Kategori BKD jika dapat diidentifikasi.
- Indikasi duplikasi.
- Status keterbacaan.
- Keterangan tambahan.

Format dokumen yang perlu ditangani meliputi PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, JPG, JPEG, dan PNG.

Buat daftar inventarisasi dalam tabel.

| No | Nama File Asli | Format | Folder Asal | Kategori BKD | Status |
|---|---|---|---|---|---|

Jangan membuat kesimpulan kategori hanya berdasarkan nama file apabila isinya belum dapat dipastikan.

Gunakan status:
- Teridentifikasi.
- Perlu diperiksa.
- Belum diklasifikasikan.
- Duplikat potensial.
- Tidak dapat diakses.

### TAHAP 2 — STANDARDISASI FORMAT NAMA FILE

Setelah inventarisasi, lakukan perancangan standar penamaan file.

Gunakan format berikut:

`TAHUN_KATEGORI_SUBKATEGORI_NAMA-AKTIVITAS_TANGGAL`

Contoh:

`2026_A_PENGAJARAN_MENGAJAR-PEMROGRAMAN-WEB_2026-03-12.pdf`

`2026_B_PENELITIAN_PUBLIKASI-JURNAL_2026-05-20.pdf`

`2026_C_PENGABDIAN_PELATIHAN-DIGITAL-MARKETING_2026-06-15.pdf`

`2026_D_PENUNJANG_PANITIA-KEGIATAN-AKADEMIK_2026-07-10.pdf`

Ketentuan penamaan:

1. Gunakan huruf kapital.
2. Gunakan underscore sebagai pemisah bagian utama.
3. Gunakan tanda hubung untuk memisahkan kata dalam satu bagian.
4. Hindari spasi, simbol tidak perlu, dan nama generik seperti `scan001.pdf`, `dokumen baru.pdf`, atau `file final revisi.pdf`.
5. Pertahankan ekstensi asli file.
6. Jangan mengarang tanggal atau periode.
7. Jika tanggal tidak diketahui, gunakan `TANPA-TANGGAL`.
8. Jika kategori belum diketahui, gunakan `BELUM-DIKLASIFIKASIKAN`.
9. Jika nama aktivitas belum dapat dipastikan, gunakan nama deskriptif sementara.
10. Nama asli harus tetap tercatat dalam inventarisasi.

Contoh tabel hasil standardisasi:

| Nama Asli | Nama Rekomendasi | Kategori | Alasan |
|---|---|---|---|
| scan001.pdf | 2026_A_PENGAJARAN_BELUM-DIKLASIFIKASIKAN_TANPA-TANGGAL.pdf | A | Isi perlu diperiksa |
| Sertifikat Seminar.pdf | 2026_D_SEMINAR-ILMIAH_TANPA-TANGGAL.pdf | D | Bukti kegiatan penunjang |

Nama di atas hanya contoh format. Penentuan nama sebenarnya harus didasarkan pada isi dokumen.

### TAHAP 3 — PERSETUJUAN DAN PENERAPAN PERUBAHAN NAMA

Sebelum melakukan perubahan nama file:

1. Tampilkan seluruh rekomendasi nama baru.
2. Kelompokkan berdasarkan folder Internal BSI dan SISTER.
3. Tampilkan file yang memiliki nama ambigu.
4. Tampilkan file yang berpotensi duplikat.
5. Minta persetujuan pengguna.
6. Setelah disetujui, lakukan perubahan nama sesuai kemampuan integrasi Google Drive.
7. Catat nama lama, nama baru, waktu perubahan, dan status proses.

Jangan menghapus dokumen duplikat secara otomatis.

Jika satu dokumen digunakan pada dua versi BKD, pertahankan satu sumber dokumen dan buat relasi penggunaan dokumen di dalam sistem.

Jika akses Google Drive tidak mendukung perubahan nama, berikan daftar rekomendasi nama dalam format CSV atau XLSX agar pengguna dapat menerapkannya secara manual.

### TAHAP 4 — ANALISIS DAN KLASIFIKASI DOKUMEN BKD

Setelah penamaan selesai, kelompokkan dokumen ke dalam empat bidang:

**A. Pendidikan dan Pengajaran**
- Kegiatan pengajaran.
- Bimbingan akademik.
- Pembimbingan tugas akhir.
- Pengujian.
- Pengembangan bahan ajar.
- Kegiatan pendidikan lainnya.

**B. Penelitian**
- Penelitian.
- Publikasi jurnal.
- Publikasi prosiding.
- Buku ilmiah.
- HKI.
- Kegiatan penelitian lainnya.

**C. Pengabdian kepada Masyarakat**
- Kegiatan pengabdian.
- Pelatihan masyarakat.
- Pendampingan.
- Penyuluhan.
- Publikasi hasil pengabdian.

**D. Penunjang**
- Kepanitiaan.
- Keanggotaan organisasi profesi.
- Seminar dan kegiatan ilmiah.
- Penghargaan.
- Tugas penunjang akademik lainnya.

Daftar subkategori di atas adalah klasifikasi awal, bukan ketentuan resmi yang otomatis berlaku.

Sesuaikan kategori dan persyaratan berdasarkan dokumen aktual serta ketentuan BKD yang digunakan.

Apabila klasifikasi belum dapat dipastikan, tandai untuk verifikasi manual.

### TAHAP 5 — ANALISIS PERBEDAAN BKD INTERNAL BSI DAN SISTER

Analisis kedua versi secara terpisah.

Perhatian khusus diberikan pada Bidang A Pendidikan dan Pengajaran.

Kebutuhan:
- BKD Internal BSI memiliki daftar aktivitas pengajaran tersendiri.
- BKD SISTER memiliki daftar aktivitas pengajaran yang dapat lebih luas atau disesuaikan dengan kebutuhan administrasi SISTER.
- Jangan menyalin seluruh aktivitas Bidang A Internal BSI ke SISTER secara otomatis.
- Jangan menganggap perbedaan daftar aktivitas sebagai kesalahan.
- Setiap versi harus memiliki daftar aktivitas, persyaratan, dan status kelengkapan sendiri.

Bidang B, C, dan D juga harus diperiksa secara independen.

Buat tabel pemetaan:

| Aktivitas | Internal BSI | SISTER | Dokumen Bukti | Catatan |
|---|---|---|---|---|

Gunakan penanda:
- Ada di kedua versi.
- Hanya ada di Internal BSI.
- Hanya ada di SISTER.
- Bukti belum tersedia.
- Perlu verifikasi.
- Tidak diperlukan.

Jangan membuat persyaratan resmi berdasarkan asumsi. Gunakan dokumen dan pedoman yang tersedia sebagai sumber.

### TAHAP 6 — AUDIT APLIKASI YANG SUDAH ADA

Setelah tahap audit dan perapian dokumen selesai, periksa aplikasi eksisting.

Identifikasi:
- Framework frontend.
- Framework backend jika ada.
- Struktur folder proyek.
- Database yang digunakan.
- Sistem autentikasi.
- Komponen UI.
- Pola routing.
- Sistem penyimpanan.
- Konfigurasi deployment.
- Integrasi eksternal yang sudah tersedia.

Buat laporan singkat kondisi aplikasi sebelum melakukan perubahan.

Ketentuan:
- Jangan mengganti framework.
- Jangan membuat aplikasi baru.
- Jangan menghapus fitur yang sudah berjalan.
- Jangan melakukan migrasi database besar tanpa kebutuhan.
- Gunakan komponen dan pola kode yang sudah ada.
- Tambahkan fitur Monitoring BKD sebagai modul baru.

### TAHAP 7 — PENGEMBANGAN MENU MONITORING BKD

Tambahkan menu utama:

`Monitoring BKD`

Submenu:

1. Dashboard BKD.
2. BKD Internal BSI.
3. BKD SISTER.
4. Perbandingan BKD.
5. Dokumen BKD.
6. Pengaturan BKD.

#### A. Dashboard BKD

Tampilkan:
- Periode BKD.
- Persentase kelengkapan Internal BSI.
- Persentase kelengkapan SISTER.
- Jumlah aktivitas Internal BSI.
- Jumlah aktivitas SISTER.
- Jumlah dokumen tersedia.
- Jumlah dokumen belum tersedia.
- Jumlah dokumen perlu verifikasi.
- Jumlah aktivitas yang belum lengkap.

Tampilkan ringkasan progres per bidang A, B, C, dan D.

#### B. Menu BKD Internal BSI

Tampilkan daftar aktivitas berdasarkan empat bidang.

Setiap aktivitas memiliki:
- Nama aktivitas.
- Kategori.
- Periode.
- Deskripsi.
- Persyaratan dokumen.
- Dokumen bukti.
- Status aktivitas.
- Catatan.

Status:
- Belum dikerjakan.
- Sudah dilakukan.
- Menunggu bukti.
- Perlu verifikasi.
- Lengkap.
- Tidak diperlukan.

#### C. Menu BKD SISTER

Memiliki struktur dan fitur yang sama dengan Internal BSI, tetapi data aktivitas dan persyaratannya independen.

Jangan menggabungkan status kedua versi.

#### D. Menu Perbandingan BKD

Tampilkan perbandingan:
- Aktivitas yang sama.
- Aktivitas yang hanya ada di Internal BSI.
- Aktivitas yang hanya ada di SISTER.
- Aktivitas dengan bukti yang sama.
- Aktivitas yang belum memiliki bukti.
- Aktivitas yang membutuhkan verifikasi.

Perbandingan hanya membantu monitoring. Sistem tidak boleh otomatis menyatakan suatu aktivitas salah atau tidak memenuhi ketentuan resmi.

#### E. Menu Dokumen BKD

Berfungsi sebagai pusat inventarisasi dokumen.

Informasi setiap dokumen:
- Nama file.
- Nama asli.
- Nama standar.
- URL Google Drive.
- ID file Google Drive jika tersedia.
- Format file.
- Ukuran file jika tersedia.
- Kategori BKD.
- Subkategori.
- Periode.
- Aktivitas terkait.
- Digunakan pada versi Internal BSI atau SISTER.
- Status verifikasi.
- Catatan.

Fitur:
- Pencarian dokumen.
- Filter kategori.
- Filter periode.
- Filter versi BKD.
- Filter status.
- Lihat dokumen melalui Google Drive.
- Hubungkan dokumen ke aktivitas.
- Gunakan satu dokumen untuk beberapa aktivitas apabila relevan.
- Gunakan satu dokumen pada dua versi BKD apabila relevan.

Jangan menggandakan file hanya untuk menghubungkannya ke dua versi BKD.

### TAHAP 8 — PERHITUNGAN KELENGKAPAN

Hitung kelengkapan secara terpisah.

Terdapat delapan kelompok perhitungan:

- Internal BSI - A.
- Internal BSI - B.
- Internal BSI - C.
- Internal BSI - D.
- SISTER - A.
- SISTER - B.
- SISTER - C.
- SISTER - D.

Gunakan rumus:

Persentase Kelengkapan = (Jumlah persyaratan wajib yang terpenuhi / Jumlah seluruh persyaratan wajib) × 100%.

Persyaratan berstatus Tidak Diperlukan tidak dimasukkan ke dalam penyebut.

Jika belum ada persyaratan yang ditetapkan, tampilkan status Belum Dikonfigurasi, bukan 0% atau 100%.

Pastikan persentase tidak mencampur status Internal BSI dengan SISTER.

Catatan: Persentase ini merupakan indikator kelengkapan dokumen dan aktivitas dalam aplikasi, bukan hasil penilaian resmi BKD.

## 5. STRUKTUR DATA YANG DIREKOMENDASIKAN

Sesuaikan dengan database eksisting. Jangan membuat tabel baru apabila struktur yang sudah ada dapat digunakan secara aman.

Entitas konseptual:

1. `bkd_periods`
   - Periode BKD.

2. `bkd_versions`
   - Internal BSI.
   - SISTER.

3. `bkd_fields`
   - A, B, C, D.

4. `bkd_activities`
   - Master aktivitas.

5. `bkd_entries`
   - Aktivitas pada periode dan versi BKD tertentu.

6. `bkd_requirements`
   - Master persyaratan setiap aktivitas berdasarkan versi BKD.

7. `bkd_entry_requirements`
   - Status pemenuhan persyaratan pada setiap entri BKD.

8. `documents`
   - Inventarisasi dokumen Google Drive.

9. `document_mappings`
   - Relasi dokumen dengan aktivitas BKD.

10. `activity_mappings`
    - Relasi atau pemetaan aktivitas antarversi BKD.

11. `verification_logs`
    - Riwayat verifikasi.

12. `import_logs`
    - Riwayat inventarisasi dan perubahan nama file.

Satu dokumen dapat dihubungkan ke beberapa aktivitas dan beberapa versi BKD.

Status kelengkapan harus tetap tersimpan secara independen pada masing-masing versi.

## 6. INTEGRASI GOOGLE DRIVE

Prioritaskan integrasi Google Drive yang aman dan sesuai dengan arsitektur aplikasi eksisting.

Jika menggunakan Google Drive API:
- Gunakan OAuth sesuai mekanisme autentikasi yang didukung.
- Simpan file ID dan URL sebagai referensi.
- Ambil metadata file jika izin memungkinkan.
- Jangan menyimpan kredensial di frontend.
- Jangan menganggap semua folder dapat diakses tanpa izin.
- Jangan membuat salinan dokumen tanpa kebutuhan.
- Jangan melakukan operasi rename atau move tanpa persetujuan.

Jika integrasi langsung belum memungkinkan, sediakan mekanisme impor metadata melalui CSV/XLSX dan pengelolaan URL dokumen secara manual.

## 7. KEBUTUHAN UI/UX

Gunakan desain yang konsisten dengan aplikasi eksisting.

Prinsip:
- Ringkas.
- Mudah dipahami.
- Responsif.
- Fokus pada progres dan kelengkapan.
- Tidak terlalu banyak tabel padat.
- Memiliki pencarian dan filter.
- Menampilkan status dengan indikator visual yang konsisten.

Dashboard harus membantu pengguna menjawab tiga pertanyaan:

1. Seberapa lengkap BKD Internal BSI?
2. Seberapa lengkap BKD SISTER?
3. Dokumen atau aktivitas apa yang masih perlu diselesaikan?

## 8. KEBUTUHAN NONFUNGSIONAL

- Aplikasi digunakan satu pengguna.
- Tidak memerlukan sistem multi-tenant.
- Tidak memerlukan sistem kolaborasi kompleks.
- Tidak perlu database baru jika database eksisting memadai.
- Pertahankan performa aplikasi.
- Validasi data sebelum penyimpanan.
- Hindari kehilangan data saat perubahan struktur.
- Sediakan mekanisme backup atau ekspor data.
- Semua perubahan nama file harus memiliki catatan perubahan.
- Semua status harus dapat diperbarui secara manual.

## 9. BATASAN VERSI PERTAMA (MVP)

Jangan mengembangkan fitur berikut sebelum fungsi utama berjalan:

- Pengiriman otomatis ke SISTER.
- Penilaian resmi BKD otomatis.
- Perhitungan angka kredit otomatis.
- Keputusan otomatis kelayakan jabatan akademik.
- OCR dan AI untuk menentukan validitas dokumen.
- Integrasi kompleks dengan berbagai sistem akademik.
- Sistem multi-user dan manajemen hak akses kompleks.

AI boleh digunakan kemudian untuk membantu membaca, menyarankan nama file, atau mengklasifikasikan dokumen, tetapi keputusan akhir tetap melalui verifikasi pengguna.

## 10. KRITERIA KEBERHASILAN

Pengembangan dianggap berhasil jika:

1. Kedua folder Google Drive telah diinventarisasi.
2. Seluruh file yang dapat diakses memiliki catatan inventarisasi.
3. Format nama file standar telah ditetapkan dan diterapkan setelah persetujuan.
4. File asli dan nama sebelumnya tetap dapat ditelusuri.
5. Dokumen dapat diklasifikasikan ke kategori A, B, C, dan D.
6. Dokumen dapat dihubungkan ke aktivitas BKD.
7. BKD Internal BSI dan SISTER memiliki daftar aktivitas independen.
8. Persyaratan Bidang A dapat berbeda pada kedua versi.
9. Progres kelengkapan dihitung secara independen.
10. Dashboard menampilkan progres kedua versi.
11. Perbandingan dapat menunjukkan perbedaan aktivitas dan bukti.
12. Fitur baru berjalan di aplikasi eksisting tanpa merusak fitur lama.

## 11. URUTAN EKSEKUSI YANG TIDAK BOLEH DILANGGAR

Kerjakan berdasarkan urutan berikut:

**FASE 1 — AUDIT DAN PERAPIAN DOKUMEN**
1. Akses folder BKD Internal BSI.
2. Akses folder BKD SISTER.
3. Inventarisasi seluruh file.
4. Periksa nama dan metadata file.
5. Identifikasi duplikasi dan file ambigu.
6. Buat standar penamaan.
7. Susun rekomendasi nama baru.
8. Minta persetujuan pengguna.
9. Terapkan perubahan nama yang disetujui.
10. Buat laporan hasil perapian.

**FASE 2 — ANALISIS KEBUTUHAN BKD**
1. Analisis isi dokumen.
2. Klasifikasikan dokumen A, B, C, dan D.
3. Identifikasi aktivitas masing-masing versi.
4. Analisis perbedaan Internal BSI dan SISTER.
5. Susun master aktivitas dan persyaratan.
6. Validasi hasil pemetaan dengan pengguna.

**FASE 3 — AUDIT APLIKASI**
1. Periksa struktur aplikasi.
2. Identifikasi teknologi yang digunakan.
3. Periksa database dan komponen yang tersedia.
4. Rancang integrasi modul Monitoring BKD.
5. Tentukan perubahan database minimum.

**FASE 4 — PENGEMBANGAN**
1. Buat menu Monitoring BKD.
2. Buat Document Registry.
3. Buat menu BKD Internal BSI.
4. Buat menu BKD SISTER.
5. Buat Dashboard.
6. Buat fitur Perbandingan BKD.
7. Buat pengaturan master aktivitas dan persyaratan.

**FASE 5 — PENGUJIAN**
1. Uji inventarisasi dokumen.
2. Uji pencarian dan filter.
3. Uji relasi dokumen dengan aktivitas.
4. Uji independensi data kedua versi.
5. Uji perhitungan kelengkapan.
6. Uji tampilan dashboard.
7. Pastikan fitur aplikasi lama tidak rusak.

## 12. INSTRUKSI PENTING UNTUK AI CODING AGENT

Jangan langsung menulis kode aplikasi.

Mulai dengan memeriksa akses kedua folder Google Drive.

Prioritaskan perapian format nama file sebagai pekerjaan pertama. Jangan melanjutkan ke pengembangan aplikasi sebelum inventarisasi, rekomendasi penamaan, dan persetujuan pengguna selesai.

Jika menemukan informasi yang tidak jelas, jangan mengarang. Tandai sebagai perlu verifikasi.

Setelah setiap fase selesai, tampilkan:
- Pekerjaan yang telah dilakukan.
- Hasil yang diperoleh.
- File atau data yang berubah.
- Masalah yang ditemukan.
- Hal yang membutuhkan persetujuan pengguna.
- Rencana fase berikutnya.

Jangan mengklaim suatu fase selesai jika belum benar-benar dikerjakan.

**TARGET AKHIR:** Aplikasi eksisting memiliki modul Monitoring BKD yang mampu mengelola BKD Internal BSI dan BKD SISTER secara independen, dengan seluruh dokumen Google Drive yang sudah distandardisasi, terinventarisasi, terklasifikasi, dan terhubung dengan aktivitas yang relevan.