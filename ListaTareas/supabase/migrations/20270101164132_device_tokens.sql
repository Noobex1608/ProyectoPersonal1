-- Teléfonos con la app de Android que reciben los avisos del servidor por Firebase.
-- Los usa telegram-reminders; los recordatorios de cada tarea los hace sonar el propio
-- teléfono, así que task-reminders no manda nada aquí.

CREATE TABLE IF NOT EXISTS public.device_tokens (
  token text PRIMARY KEY CHECK (char_length(token) BETWEEN 1 AND 1000),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE INDEX IF NOT EXISTS device_tokens_user_idx ON public.device_tokens (user_id);

-- Sin políticas: la app solo escribe con la función de abajo y solo lee el servidor
ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.device_tokens FROM anon, authenticated;

-- Un teléfono avisa solo a la última cuenta que entró en él. Con RLS, la segunda cuenta
-- no podría quitarle la fila a la primera: por eso es SECURITY DEFINER.
CREATE OR REPLACE FUNCTION public.register_device_token(device_token text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.mfa_ok() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.device_tokens (token, user_id) VALUES (device_token, auth.uid())
  ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_device_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device_token(text) TO authenticated;
