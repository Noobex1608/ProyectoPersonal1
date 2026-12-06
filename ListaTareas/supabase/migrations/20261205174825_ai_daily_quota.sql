-- Límite diario de uso de IA por usuario.
-- Las Edge Functions (ai-proxy, ai-tutor, telegram-bot) llaman a consume_ai_quota
-- antes de cada petición a Gemini o Groq. Si el usuario llegó a su tope del día,
-- la función devuelve allowed = false y la petición no llega a la API de pago.

CREATE TABLE IF NOT EXISTS public.ai_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('generate', 'embed')),
  calls integer NOT NULL DEFAULT 0 CHECK (calls >= 0),
  PRIMARY KEY (user_id, day, kind)
);

COMMENT ON TABLE public.ai_usage IS 'Llamadas a IA por usuario y día. generate = texto/imagen; embed = embeddings de PDFs.';

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

-- Cada usuario puede ver su propio consumo; nadie escribe desde el cliente.
DROP POLICY IF EXISTS "ai_usage_select_own" ON public.ai_usage;
CREATE POLICY "ai_usage_select_own" ON public.ai_usage
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Suma una llamada de forma atómica solo si no se ha llegado al límite.
-- La llaman las Edge Functions con la service role: recibe el user_id ya
-- verificado a partir del JWT, por eso no se expone a anon ni authenticated.
CREATE OR REPLACE FUNCTION public.consume_ai_quota(
  p_user_id uuid,
  p_day date,
  p_kind text,
  p_limit integer
)
RETURNS TABLE (allowed boolean, used integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_calls integer;
BEGIN
  INSERT INTO public.ai_usage AS u (user_id, day, kind, calls)
  VALUES (p_user_id, p_day, p_kind, 1)
  ON CONFLICT (user_id, day, kind) DO UPDATE
    SET calls = u.calls + 1
    WHERE u.calls < p_limit
  RETURNING u.calls INTO v_calls;

  IF v_calls IS NULL THEN
    SELECT u.calls INTO v_calls
    FROM public.ai_usage u
    WHERE u.user_id = p_user_id AND u.day = p_day AND u.kind = p_kind;
    RETURN QUERY SELECT false, COALESCE(v_calls, 0);
  ELSE
    RETURN QUERY SELECT true, v_calls;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_quota(uuid, date, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_quota(uuid, date, text, integer) TO service_role;

-- Los registros de más de 60 días no aportan nada; se pueden borrar a mano o con pg_cron:
--   DELETE FROM public.ai_usage WHERE day < current_date - 60;
