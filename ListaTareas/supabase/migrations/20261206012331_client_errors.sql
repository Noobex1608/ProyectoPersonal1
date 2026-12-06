-- Errores de la app en los dispositivos de los usuarios (src/utils/errorReporter.ts).
-- La app solo puede escribir; leerlos es cosa del panel de Supabase (service role).

CREATE TABLE IF NOT EXISTS public.client_errors (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Si se borra la cuenta, sus errores se quedan sin dueño (no dicen nada personal)
  user_id uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 1000),
  stack text CHECK (char_length(stack) <= 4000),
  source text CHECK (char_length(source) <= 40),
  url text CHECK (char_length(url) <= 500),
  app_version text CHECK (char_length(app_version) <= 80),
  user_agent text CHECK (char_length(user_agent) <= 300),
  online boolean,
  standalone boolean
);

CREATE INDEX IF NOT EXISTS client_errors_created_at_idx ON public.client_errors (created_at DESC);

ALTER TABLE public.client_errors ENABLE ROW LEVEL SECURITY;

-- Insertar: con o sin sesión (hay errores antes de entrar), pero nunca a nombre de otro
DROP POLICY IF EXISTS "client_errors_insert" ON public.client_errors;
CREATE POLICY "client_errors_insert" ON public.client_errors
  FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = (SELECT auth.uid()));

-- Sin políticas de SELECT/UPDATE/DELETE: desde la app no se pueden leer ni tocar

-- Limpieza: se guardan 30 días
CREATE OR REPLACE FUNCTION public.prune_client_errors() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM public.client_errors WHERE created_at < now() - interval '30 days';
$$;
REVOKE ALL ON FUNCTION public.prune_client_errors() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('prune-client-errors') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'prune-client-errors');
    PERFORM cron.schedule('prune-client-errors', '15 4 * * *', 'SELECT public.prune_client_errors()');
  END IF;
END $$;
