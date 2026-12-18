-- OutputLab 0013 — Acuan Visualisasi pada Naskah Konten
-- Menambahkan kolom visual_reference (teks acuan visualisasi siap salin ke AI).

alter table public.content_scripts
  add column if not exists visual_reference text;
