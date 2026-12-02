-- Flag hasil cek GetContact per nomor. Hanya service role (server) yang boleh akses.
-- Tidak menyimpan tag mentah atau nama; hanya jumlah tag penipuan, kata kamus, dan kategorinya.
CREATE TABLE IF NOT EXISTS public.getcontact_flags (
    phone        text PRIMARY KEY,
    fraud_tags   int NOT NULL,
    words        text[] NOT NULL DEFAULT '{}',
    categories   text[] NOT NULL DEFAULT '{}',
    checked_at   timestamptz NOT NULL DEFAULT now()
);

-- RLS aktif tanpa policy: anon/authenticated tidak bisa baca atau tulis.
ALTER TABLE public.getcontact_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.getcontact_flags FROM anon, authenticated;
