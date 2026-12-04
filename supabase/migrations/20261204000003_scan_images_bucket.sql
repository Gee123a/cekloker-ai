-- Screenshot yang di-scan user login, untuk /riwayat. Privat: tiap user hanya bisa membaca foldernya sendiri.
INSERT INTO storage.buckets (id, name, public)
VALUES ('scan-images', 'scan-images', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users read own scan images" ON storage.objects;
CREATE POLICY "Users read own scan images" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'scan-images' AND (storage.foldername(name))[1] = auth.uid()::text);
