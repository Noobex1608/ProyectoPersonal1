-- Registro de gastos (fase 1: se apuntan y consultan desde el bot de Telegram).
-- Una sola moneda (USD); las categorías son fijas para que no se multipliquen.
CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount numeric(10, 2) NOT NULL CHECK (amount > 0),
  category text NOT NULL DEFAULT 'otros'
    CHECK (category IN ('comida', 'transporte', 'universidad', 'compras', 'ocio', 'otros')),
  description text,
  spent_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'telegram')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX expenses_user_spent_at_idx ON public.expenses (user_id, spent_at DESC);

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios ven sus gastos" ON public.expenses
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios crean sus gastos" ON public.expenses
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios actualizan sus gastos" ON public.expenses
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios eliminan sus gastos" ON public.expenses
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);
