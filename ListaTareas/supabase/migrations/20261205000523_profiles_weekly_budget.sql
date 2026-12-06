-- Presupuesto semanal de gastos (fase 2): el bot avisa al llegar al 80 %.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS weekly_budget numeric(10, 2) CHECK (weekly_budget IS NULL OR weekly_budget > 0);
COMMENT ON COLUMN public.profiles.weekly_budget IS 'Presupuesto semanal de gastos (lunes a domingo). NULL = sin presupuesto.';
