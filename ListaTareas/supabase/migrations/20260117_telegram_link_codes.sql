-- Tabla para códigos de vinculación de Telegram
-- Fecha: 2026-01-17

CREATE TABLE IF NOT EXISTS public.telegram_link_codes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  code character varying(6) NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  used boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()),
  CONSTRAINT telegram_link_codes_pkey PRIMARY KEY (id),
  CONSTRAINT telegram_link_codes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT telegram_link_codes_code_unique UNIQUE (code)
);

-- Índices para búsquedas rápidas
CREATE INDEX IF NOT EXISTS idx_telegram_link_codes_code ON public.telegram_link_codes(code) WHERE NOT used;
CREATE INDEX IF NOT EXISTS idx_telegram_link_codes_user_id ON public.telegram_link_codes(user_id);

-- Función para limpiar códigos expirados automáticamente
CREATE OR REPLACE FUNCTION clean_expired_telegram_codes()
RETURNS void AS $$
BEGIN
  DELETE FROM public.telegram_link_codes
  WHERE expires_at < NOW() OR used = true;
END;
$$ LANGUAGE plpgsql;

-- Comentarios
COMMENT ON TABLE public.telegram_link_codes IS 'Códigos temporales para vincular cuentas de Telegram';
COMMENT ON COLUMN public.telegram_link_codes.code IS 'Código de 6 dígitos para vinculación';
COMMENT ON COLUMN public.telegram_link_codes.expires_at IS 'Fecha de expiración del código (10 minutos)';
