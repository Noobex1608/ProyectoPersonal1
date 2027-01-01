-- Con la app de Android cerrada, su widget y sus alarmas no se enteran de lo que cambia en
-- la web o por Telegram. Cada cambio marca los teléfonos de la cuenta y task-reminders (cron
-- cada minuto) les manda un mensaje silencioso para que sincronicen.

ALTER TABLE public.device_tokens ADD COLUMN IF NOT EXISTS stale boolean NOT NULL DEFAULT false;

-- SECURITY DEFINER: el usuario que cambia la tarea no tiene acceso a device_tokens
CREATE OR REPLACE FUNCTION public.mark_devices_stale() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.device_tokens SET stale = true
  WHERE user_id = COALESCE(NEW.user_id, OLD.user_id) AND NOT stale;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_devices_stale() FROM PUBLIC, anon, authenticated;

-- Sin reminder_sent: lo cambia el servidor al avisar y en el teléfono no se ve
DROP TRIGGER IF EXISTS todos_mark_devices_stale ON public.todos;
CREATE TRIGGER todos_mark_devices_stale
  AFTER INSERT OR DELETE OR UPDATE OF title, description, priority, status, due_date, completed_at, category_id, reminders
  ON public.todos
  FOR EACH ROW EXECUTE FUNCTION public.mark_devices_stale();
