-- Semua tag mentah GetContact per nomor (bisa memuat nama orang). Hanya service role (server).
CREATE TABLE IF NOT EXISTS public.getcontact_tags (
    phone       text PRIMARY KEY,
    tags        jsonb NOT NULL,
    checked_at  timestamptz NOT NULL DEFAULT now()
);

-- RLS aktif tanpa policy: anon/authenticated tidak bisa baca atau tulis.
ALTER TABLE public.getcontact_tags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.getcontact_tags FROM anon, authenticated;
