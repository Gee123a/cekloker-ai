-- Wajib: 20261202000001_blacklist_sync_fix.sql sudah diterapkan (trigger harus melewati '-').
DO $guard$
DECLARE
    def text := coalesce(pg_get_functiondef(to_regprocedure('public.sync_verified_report_to_blacklist()')), '');
BEGIN
    IF strpos(def, $s$suspect_contact NOT IN ('', '-')$s$) = 0
       OR strpos(def, $s$suspect_payment_account NOT IN ('', '-')$s$) = 0 THEN
        RAISE EXCEPTION 'Run 20261202000001_blacklist_sync_fix.sql first, then run this file again.';
    END IF;
END
$guard$;

-- Screenshot yang ditinjau pengelola. Berisi teks pesan: hanya service role yang boleh akses.
CREATE TABLE IF NOT EXISTS public.imported_messages (
    image_sha256 text PRIMARY KEY,
    label        text NOT NULL CHECK (label IN ('scam', 'legit')),
    platform     text,
    message_text text NOT NULL,
    phones       text[] NOT NULL DEFAULT '{}',
    accounts     text[] NOT NULL DEFAULT '{}',
    company      text,
    scam_type    text,
    created_at   timestamptz NOT NULL DEFAULT now()
);

-- RLS aktif tanpa policy: anon/authenticated tidak bisa baca atau tulis.
ALTER TABLE public.imported_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.imported_messages FROM anon, authenticated;

-- Tambah 'LINE' ke platform_contact
ALTER TABLE public.fraud_reports
    DROP CONSTRAINT IF EXISTS fraud_reports_platform_contact_check,
    ADD CONSTRAINT fraud_reports_platform_contact_check CHECK (
        platform_contact IN (
            'Instagram DM',
            'Threads',
            'LinkedIn InMail',
            'Telegram',
            'SMS',
            'WhatsApp',
            'Facebook Jobs',
            'LINE'
        )
    );
