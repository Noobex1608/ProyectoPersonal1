-- Agregar soporte para Telegram Bot
-- Fecha: 2026-01-17

-- Agregar columna telegram_id a la tabla profiles
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS telegram_id BIGINT UNIQUE;

-- Índice para búsquedas rápidas
CREATE INDEX IF NOT EXISTS idx_profiles_telegram_id ON public.profiles(telegram_id);

-- Comentario explicativo
COMMENT ON COLUMN public.profiles.telegram_id IS 'ID de usuario de Telegram vinculado a esta cuenta';
