-- ============================================================
-- Correcciones de seguridad sobre migraciones anteriores
-- ============================================================

-- 1. telegram_link_codes se creó SIN Row Level Security: con la anon key
--    cualquiera podía leer los códigos de vinculación de otros usuarios.
--    El frontend solo inserta sus propios códigos; el bot usa service role.
ALTER TABLE public.telegram_link_codes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios crean sus códigos de vinculación"
  ON public.telegram_link_codes FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Usuarios ven sus códigos de vinculación"
  ON public.telegram_link_codes FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

-- 2. Las vistas se ejecutaban con los permisos de su dueño (saltándose RLS),
--    así que cualquier usuario podía ver las estadísticas de todos.
ALTER VIEW public.study_statistics SET (security_invoker = true);
ALTER VIEW public.exam_statistics SET (security_invoker = true);

-- 3. Fijar search_path en funciones (recomendación del linter de Supabase)
ALTER FUNCTION public.update_updated_at_column() SET search_path = '';
ALTER FUNCTION public.clean_expired_telegram_codes() SET search_path = '';
ALTER FUNCTION public.match_pdf_chunks(vector, UUID, VARCHAR, FLOAT, INT) SET search_path = public, extensions;
