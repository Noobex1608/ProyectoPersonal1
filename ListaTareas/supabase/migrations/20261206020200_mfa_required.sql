-- Verificación en dos pasos: quien la tiene activada solo ve y cambia sus datos
-- con una sesión que pasó el segundo paso (aal2). Sin esto, con solo la
-- contraseña se podría leer todo por la API aunque la app pida el código.
--
-- Es una política RESTRICTIVE: se suma (AND) a las que ya tiene cada tabla.
-- Se aplica a todas las tablas de public con RLS salvo client_errors (los
-- errores se registran también antes de entrar). Al crear una tabla nueva con
-- datos de usuario, añádele la misma política.

CREATE OR REPLACE FUNCTION public.mfa_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      OR NOT EXISTS (
        SELECT 1 FROM auth.mfa_factors
        WHERE user_id = auth.uid() AND status = 'verified'
      );
$$;

REVOKE ALL ON FUNCTION public.mfa_ok() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mfa_ok() TO authenticated;

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND rowsecurity AND tablename <> 'client_errors'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS mfa_required ON public.%I', t.tablename);
    EXECUTE format(
      'CREATE POLICY mfa_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated
         USING ((SELECT public.mfa_ok())) WITH CHECK ((SELECT public.mfa_ok()))',
      t.tablename
    );
  END LOOP;
END $$;

-- Y los PDFs de estudio en Storage
DROP POLICY IF EXISTS mfa_required ON storage.objects;
CREATE POLICY mfa_required ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.mfa_ok())) WITH CHECK ((SELECT public.mfa_ok()));
