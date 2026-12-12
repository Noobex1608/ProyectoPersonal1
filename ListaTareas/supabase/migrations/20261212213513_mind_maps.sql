-- Mapas mentales guardados del Modo Estudio. Cada mapa se guarda junto a su
-- origen (un tema explicado o un PDF) para volver a abrirlo sin gastar otra
-- llamada a la IA. `tree` es el árbol JSON del que la app construye el
-- diagrama; `source_key` es el tema o el nombre del PDF ya normalizados.

CREATE TABLE IF NOT EXISTS public.mind_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('topic', 'pdf')),
  source_key text NOT NULL CHECK (char_length(source_key) BETWEEN 1 AND 300),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  tree jsonb NOT NULL CHECK (jsonb_typeof(tree) = 'object' AND pg_column_size(tree) < 65536),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source, source_key)
);

CREATE INDEX IF NOT EXISTS mind_maps_user_updated_idx
  ON public.mind_maps (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS mind_maps_set_updated_at ON public.mind_maps;
CREATE TRIGGER mind_maps_set_updated_at
  BEFORE UPDATE ON public.mind_maps
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.mind_maps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mind_maps_select_own" ON public.mind_maps;
CREATE POLICY "mind_maps_select_own" ON public.mind_maps
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "mind_maps_insert_own" ON public.mind_maps;
CREATE POLICY "mind_maps_insert_own" ON public.mind_maps
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "mind_maps_update_own" ON public.mind_maps;
CREATE POLICY "mind_maps_update_own" ON public.mind_maps
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "mind_maps_delete_own" ON public.mind_maps;
CREATE POLICY "mind_maps_delete_own" ON public.mind_maps
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));
