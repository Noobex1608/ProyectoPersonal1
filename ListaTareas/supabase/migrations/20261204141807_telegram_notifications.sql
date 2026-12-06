-- ============================================================
-- Los recordatorios pasan de correo (Mailjet) a Telegram:
-- las columnas de correo de notifications se sustituyen por "message".
-- ============================================================

ALTER TABLE public.notifications RENAME COLUMN email_body TO message;
ALTER TABLE public.notifications DROP COLUMN IF EXISTS email_subject;

COMMENT ON TABLE public.notifications IS 'Recordatorios enviados por Telegram (los escribe la Edge Function telegram-reminders)';
COMMENT ON COLUMN public.notifications.message IS 'Texto del mensaje enviado por Telegram';
