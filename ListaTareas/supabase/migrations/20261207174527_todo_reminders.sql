-- Recordatorios que elige el usuario para cada tarea («Recordarme» en el formulario).
--
-- La app los guarda en la propia tarea (todos.reminders), así viajan con ella
-- también sin conexión (bandeja de salida de la app). Cada elemento es:
--   {"before": 60}                 → 60 minutos antes de la fecha límite
--   {"at": "2026-12-08T13:00:00Z"} → a esa hora exacta
--
-- Un trigger los convierte en filas de todo_reminders con la hora ya calculada,
-- y la Edge Function task-reminders (cron cada minuto) manda los que tocan.

-- ── Columna en todos ────────────────────────────────────────────────────────

-- ¿Es una lista de recordatorios válida? Como mucho 5, y cada uno de un tipo.
CREATE OR REPLACE FUNCTION public.valid_todo_reminders(value jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  item jsonb;
BEGIN
  IF jsonb_typeof(value) <> 'array' OR jsonb_array_length(value) > 5 THEN
    RETURN false;
  END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(value) LOOP
    IF jsonb_typeof(item) <> 'object' THEN
      RETURN false;
    ELSIF item ? 'before' THEN
      -- Entre la hora de entrega y 30 días antes
      IF jsonb_typeof(item->'before') <> 'number'
        OR (item->>'before')::numeric <> trunc((item->>'before')::numeric)
        OR (item->>'before')::numeric NOT BETWEEN 0 AND 43200 THEN
        RETURN false;
      END IF;
    ELSIF item ? 'at' THEN
      IF jsonb_typeof(item->'at') <> 'string' THEN
        RETURN false;
      END IF;
      PERFORM (item->>'at')::timestamptz;
    ELSE
      RETURN false;
    END IF;
  END LOOP;
  RETURN true;
EXCEPTION WHEN others THEN
  -- Una fecha que no se puede leer
  RETURN false;
END;
$$;

ALTER TABLE public.todos
  ADD COLUMN IF NOT EXISTS reminders jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.todos DROP CONSTRAINT IF EXISTS todos_reminders_valid;
ALTER TABLE public.todos
  ADD CONSTRAINT todos_reminders_valid CHECK (public.valid_todo_reminders(reminders));

COMMENT ON COLUMN public.todos.reminders IS
  'Recordatorios elegidos: [{"before": minutos antes de due_date} | {"at": instante ISO}]. Ver todo_reminders.';

-- ── Recordatorios con la hora calculada ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.todo_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  todo_id uuid NOT NULL REFERENCES public.todos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  remind_at timestamptz NOT NULL,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Un mismo instante se avisa una sola vez aunque la tarea se edite después
  UNIQUE (todo_id, remind_at)
);

-- Lo que mira el cron cada minuto: solo lo pendiente
CREATE INDEX IF NOT EXISTS todo_reminders_due_idx
  ON public.todo_reminders (remind_at) WHERE sent_at IS NULL;
CREATE INDEX IF NOT EXISTS todo_reminders_user_idx ON public.todo_reminders (user_id);

ALTER TABLE public.todo_reminders ENABLE ROW LEVEL SECURITY;

-- La app puede ver los suyos; escribir solo lo hace el trigger
DROP POLICY IF EXISTS "todo_reminders_select_own" ON public.todo_reminders;
CREATE POLICY "todo_reminders_select_own" ON public.todo_reminders
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Rehace los recordatorios pendientes de una tarea al crearla o al cambiar sus
-- recordatorios, su fecha o su estado. Los ya mandados se quedan como están.
CREATE OR REPLACE FUNCTION public.sync_todo_reminders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.todo_reminders WHERE todo_id = NEW.id AND sent_at IS NULL;

  -- Terminada o cancelada: nada que recordar
  IF NEW.user_id IS NULL OR NEW.status NOT IN ('pending', 'in_progress') THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.todo_reminders (todo_id, user_id, remind_at)
  SELECT DISTINCT NEW.id, NEW.user_id, calc.remind_at
  FROM (
    SELECT CASE
      WHEN item ? 'at' THEN (item->>'at')::timestamptz
      WHEN item ? 'before' AND NEW.due_date IS NOT NULL
        THEN NEW.due_date - make_interval(mins => (item->>'before')::int)
    END AS remind_at
    FROM jsonb_array_elements(NEW.reminders) AS item
  ) AS calc
  -- Lo que ya pasó no se avisa (un minuto de margen por si se guarda justo a la hora)
  WHERE calc.remind_at IS NOT NULL AND calc.remind_at > now() - interval '1 minute'
  ON CONFLICT (todo_id, remind_at) DO NOTHING;

  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_todo_reminders() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS todos_sync_reminders ON public.todos;
CREATE TRIGGER todos_sync_reminders
  AFTER INSERT OR UPDATE OF reminders, due_date, status ON public.todos
  FOR EACH ROW EXECUTE FUNCTION public.sync_todo_reminders();

-- ── Para el cron ────────────────────────────────────────────────────────────

-- Toma los recordatorios que ya tocan y los marca como mandados en el mismo paso,
-- así dos ejecuciones que se crucen no avisan dos veces. Devuelve solo los de
-- tareas aún abiertas y no muy atrasados (si el cron estuvo parado, un aviso de
-- hace horas ya no sirve).
CREATE OR REPLACE FUNCTION public.claim_due_reminders(max_rows integer DEFAULT 200)
RETURNS TABLE (
  reminder_id uuid,
  todo_id uuid,
  user_id uuid,
  title text,
  due_date timestamptz,
  remind_at timestamptz
)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH due AS (
    SELECT r.id
    FROM public.todo_reminders r
    WHERE r.sent_at IS NULL AND r.remind_at <= now()
    ORDER BY r.remind_at
    LIMIT max_rows
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.todo_reminders r
    SET sent_at = now()
    FROM due
    WHERE r.id = due.id
    RETURNING r.id, r.todo_id, r.user_id, r.remind_at
  )
  SELECT c.id, c.todo_id, c.user_id, t.title, t.due_date, c.remind_at
  FROM claimed c
  JOIN public.todos t ON t.id = c.todo_id
  WHERE t.status IN ('pending', 'in_progress')
    AND c.remind_at > now() - interval '6 hours';
$$;
REVOKE ALL ON FUNCTION public.claim_due_reminders(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_reminders(integer) TO service_role;
