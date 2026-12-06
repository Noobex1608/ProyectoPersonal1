-- ============================================================
-- Endurecimiento según los avisos del linter de Supabase
-- ============================================================

-- 1. La app exige iniciar sesión para todo: el rol anon no necesita
--    acceso a ninguna tabla ni función de public (RLS ya filtraba las filas,
--    pero así tampoco aparecen en la API/GraphQL sin sesión).
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;

-- 2. handle_new_user solo debe ejecutarse desde el trigger de auth.users
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 3. Evaluar auth.uid() una sola vez por consulta y no por fila
ALTER POLICY "Usuarios pueden ver sus propias sesiones de estudio" ON public.study_sessions
  USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios pueden crear sus propias sesiones de estudio" ON public.study_sessions
  WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios pueden actualizar sus propias sesiones de estudio" ON public.study_sessions
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios pueden eliminar sus propias sesiones de estudio" ON public.study_sessions
  USING ((SELECT auth.uid()) = user_id);

ALTER POLICY "Usuarios pueden ver sus propios exámenes" ON public.exams
  USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios pueden crear sus propios exámenes" ON public.exams
  WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios pueden eliminar sus propios exámenes" ON public.exams
  USING ((SELECT auth.uid()) = user_id);

ALTER POLICY "Usuarios pueden ver sus propios resultados" ON public.exam_results
  USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios pueden crear sus propios resultados" ON public.exam_results
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER POLICY "Usuarios pueden ver sus propios chunks" ON public.pdf_chunks
  USING ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios pueden insertar sus propios chunks" ON public.pdf_chunks
  WITH CHECK ((SELECT auth.uid()) = user_id);
ALTER POLICY "Usuarios pueden eliminar sus propios chunks" ON public.pdf_chunks
  USING ((SELECT auth.uid()) = user_id);
