# TASK: Membangun AI Content Compass

## Tujuan

Membangun fitur analisis coverage konten Instagram berdasarkan kurikulum ideal AI, Machine Learning, Deep Learning, NLP, LLM, RAG, AI Agents, Generative AI, dan MLOps.

Sistem harus membandingkan caption dan hashtag dari seluruh akun Instagram milik satu user dengan taksonomi kurikulum ideal.

Tujuan utamanya adalah menemukan topik yang sudah dibahas, belum dibahas, atau masih perlu ditinjau.

## Batasan Teknologi

- Frontend: Next.js App Router
- Bahasa: TypeScript
- Database: Supabase PostgreSQL
- Deployment: Vercel
- Text analysis: TF-IDF dan cosine similarity
- Tidak menggunakan AI/LLM untuk klasifikasi atau pemetaan topik.
- Tidak menggunakan vector database.
- Tidak membuat microservices.
- Tidak menggandakan data sumber Instagram.

## Prinsip Utama

1. `instagram_posts` adalah sumber data utama.
2. Gunakan kolom `description` sebagai sumber teks.
3. Hashtag diekstraksi dari `description`.
4. Tidak membuat kolom title atau tabel metadata konten baru.
5. Semua akun Instagram milik user termasuk dalam analisis.
6. Satu post boleh memiliki lebih dari satu topik.
7. Hasil pemetaan otomatis harus bisa dikoreksi manusia.
8. Keputusan manual tidak boleh ditimpa oleh proses analisis otomatis.
9. Match Score bukan persentase penguasaan atau coverage.
10. Coverage dihitung berdasarkan jumlah topik kurikulum yang benar-benar tercakup, bukan jumlah postingan.

## PHASE 1 — PROJECT AUDIT

Periksa:
- Struktur direktori project.
- Versi Next.js dan TypeScript.
- Struktur Supabase client.
- Sistem autentikasi.
- Pola API/server actions yang sudah digunakan.
- Struktur tabel `instagram_posts`.
- Primary key dan foreign key.
- Index yang tersedia.
- Kebijakan RLS.

Jangan mengubah file atau database pada tahap ini.

Output:
- Project audit report.
- Database schema report.
- Risiko kompatibilitas.
- Rekomendasi implementasi.

## PHASE 2 — CURRICULUM DESIGN

Buat taksonomi kurikulum ideal secara hierarkis.

Domain awal:
1. AI Fundamentals
2. Machine Learning
3. Deep Learning
4. Natural Language Processing
5. Large Language Models
6. Retrieval-Augmented Generation
7. AI Agents
8. Generative AI
9. MLOps

Setiap topik harus memiliki:
- Nama topik.
- Parent topic.
- Deskripsi.
- Learning outcome.
- Keywords.
- Synonyms.
- Target weight.
- Status aktif.

Pastikan taksonomi secara konseptual benar. Contoh: PCA masuk Dimensionality Reduction, bukan algoritma clustering.

Output:
- Curriculum tree.
- Daftar topik dan subtopik.
- Keywords dan synonyms.
- Identifikasi kemungkinan duplikasi topik.

## PHASE 3 — DATABASE DESIGN

Rancang tabel:
- knowledge_topics
- knowledge_keywords
- instagram_post_topic_matches
- coverage_analysis_runs
- knowledge_topic_targets

Gunakan relasi yang konsisten dengan struktur database aktual.

Perhatikan:
- Composite foreign key untuk `user_id`.
- Unique constraints.
- Index untuk query utama.
- RLS.
- Cascading behavior.
- Timestamp.
- Algorithm version.
- Caption hash untuk mendeteksi perubahan konten.

Jangan menjalankan migration sebelum desain dan asumsi relasi disetujui.

Output:
- ERD.
- SQL migration.
- Penjelasan RLS.
- Migration rollback plan.

## PHASE 4 — TEXT ANALYSIS ENGINE

Implementasikan:
1. Caption preprocessing.
2. Hashtag extraction.
3. Text normalization.
4. Tokenization.
5. Stopword handling.
6. TF-IDF.
7. Cosine similarity.
8. Keyword matching.

Gunakan corpus bersama yang konsisten untuk perhitungan IDF.

Jangan menghitung IDF secara terpisah untuk setiap caption.

Jangan menghilangkan istilah teknis seperti:
- PCA
- K-Means
- LLM
- RAG
- CNN
- RNN
- Transformer

Output:
- Modul TypeScript yang terpisah.
- Unit tests.
- Contoh hasil analisis.
- Dokumentasi algoritma.

## PHASE 5 — TOPIC MAPPING

Bandingkan setiap caption dengan representasi topik kurikulum.

Simpan:
- Post ID.
- Topic ID.
- Similarity score.
- Algorithm version.
- Analysis run ID.
- Analysis timestamp.
- Mapping source.
- Status validasi manual.

Sediakan tindakan:
- Confirm.
- Reject.
- Change topic.
- Add another topic.

Pastikan keputusan manual tetap berlaku ketika analisis otomatis dijalankan ulang.

Output:
- Mapping engine.
- Manual correction workflow.
- Unit tests.

## PHASE 6 — COVERAGE ANALYSIS

Hitung:
- Total topik target.
- Topik covered.
- Topik needs review.
- Topik gap.
- Coverage keseluruhan.
- Coverage per domain.

Gunakan topik target pada level leaf/subtopic agar tidak menghitung parent dan child secara ganda.

Jangan menjadikan jumlah postingan sebagai pembagi coverage.

Jangan menyimpulkan kedalaman pembahasan hanya dari cosine similarity.

Output:
- Coverage calculation module.
- Gap detection.
- Contoh hasil per domain.

## PHASE 7 — DASHBOARD

Buat dashboard dengan:
- Overall coverage.
- Coverage per domain.
- Daftar topik yang sudah dibahas.
- Daftar topik yang belum dibahas.
- Topik yang perlu review.
- Daftar Instagram post per topik.
- Filter berdasarkan akun Instagram.
- Filter berdasarkan tanggal.
- Riwayat analisis.

Semua data harus mengikuti hak akses user.

## PHASE 8 — TESTING

Uji:
- Akurasi pemetaan menggunakan sampel yang diberi label manual.
- Ketepatan cosine similarity.
- Perubahan caption.
- Perubahan taksonomi.
- Mapping manual.
- Reprocessing.
- Duplikasi data.
- Isolasi data antar-user.
- RLS.
- Performa untuk 100–1.000 postingan.

Kalibrasi threshold menggunakan data berlabel manual. Jangan menganggap threshold 0.7 sebagai standar universal.

## PHASE 9 — DEPLOYMENT

- Jalankan migration yang telah disetujui.
- Jalankan test.
- Verifikasi environment variables.
- Deploy ke Vercel.
- Uji autentikasi.
- Uji RLS.
- Uji analisis end-to-end.

## ATURAN KERJA AGENT

- Kerjakan satu phase pada satu waktu.
- Jangan langsung mengimplementasikan seluruh sistem.
- Jangan mengubah struktur database sebelum audit.
- Jangan menghapus atau mengubah data Instagram yang sudah ada.
- Jangan membuat asumsi tentang relasi user_id.
- Jangan menggunakan AI/LLM untuk klasifikasi.
- Jangan menimpa keputusan manual.
- Setiap phase harus menghasilkan laporan dan daftar file yang dibuat atau diubah.
- Laporkan risiko dan asumsi sebelum mengambil keputusan arsitektur.
- Minta persetujuan sebelum migration atau perubahan data produksi.

Mulai dari PHASE 1. Berhenti setelah audit selesai dan tunggu persetujuan sebelum masuk PHASE 2.