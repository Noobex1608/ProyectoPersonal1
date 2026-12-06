-- Bucket privado para los PDFs de estudio (lo usan el Modo Estudio de la web y el bot de Telegram).
-- Cada usuario guarda sus archivos en una carpeta con su propio ID: <user_id>/<archivo>.pdf
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('study-pdfs', 'study-pdfs', false, 20971520, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Usuarios suben PDFs a su carpeta"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'study-pdfs' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "Usuarios leen sus PDFs"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'study-pdfs' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY "Usuarios borran sus PDFs"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'study-pdfs' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
