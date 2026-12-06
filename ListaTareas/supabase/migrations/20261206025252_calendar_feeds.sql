-- Enlace privado de calendario (.ics) con las entregas de cada usuario, para
-- suscribirse desde Google Calendar, Apple o Outlook. Lo sirve la Edge Function
-- calendar-feed, que busca el token con la service role.
--
-- El token solo lo crean o cambian estas funciones: la app puede leer el suyo,
-- pero no escribirlo (así siempre es aleatorio y largo).

CREATE TABLE IF NOT EXISTS public.calendar_feeds (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (char_length(token) >= 40),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.calendar_feeds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "calendar_feeds_select_own" ON public.calendar_feeds;
CREATE POLICY "calendar_feeds_select_own" ON public.calendar_feeds
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Crea el enlace o lo cambia por uno nuevo (el anterior deja de funcionar)
CREATE OR REPLACE FUNCTION public.rotate_calendar_token() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sin sesión' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.calendar_feeds (user_id, token)
  VALUES (auth.uid(), new_token)
  ON CONFLICT (user_id) DO UPDATE SET token = EXCLUDED.token, created_at = now();
  RETURN new_token;
END;
$$;

-- Quita el enlace: los calendarios suscritos dejan de recibir cambios
CREATE OR REPLACE FUNCTION public.disable_calendar_feed() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.calendar_feeds WHERE user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.rotate_calendar_token() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.disable_calendar_feed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_calendar_token() TO authenticated;
GRANT EXECUTE ON FUNCTION public.disable_calendar_feed() TO authenticated;
