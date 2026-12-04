-- /riwayat: user yang login hanya bisa membaca scan miliknya sendiri. Scan tamu (user_id NULL) tetap tidak terbaca.
DROP POLICY IF EXISTS "Users read own scans" ON public.scam_scans;
CREATE POLICY "Users read own scans" ON public.scam_scans
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id);
