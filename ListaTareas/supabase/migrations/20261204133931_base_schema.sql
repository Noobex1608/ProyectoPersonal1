-- ============================================================
-- Esquema base de la aplicación (reconstruido desde
-- src/interfaces/database.types.ts y el uso real en el código).
-- Debe ejecutarse ANTES que el resto de migraciones, que solo
-- añaden columnas y tablas nuevas sobre estas.
-- ============================================================

-- ------------------------------------------------------------
-- Utilidad: mantener updated_at al día
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------
-- profiles (1:1 con auth.users)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  notification_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  notification_time TIME NOT NULL DEFAULT '09:00',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios ven su propio perfil"
  ON public.profiles FOR SELECT USING ((SELECT auth.uid()) = id);
CREATE POLICY "Usuarios actualizan su propio perfil"
  ON public.profiles FOR UPDATE USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);

CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Crear el perfil automáticamente al registrarse (signUp envía full_name en metadata)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Crear perfil para los usuarios que ya existían antes del trigger
INSERT INTO public.profiles (id, email, full_name)
SELECT id, COALESCE(email, ''), raw_user_meta_data ->> 'full_name'
FROM auth.users
ON CONFLICT (id) DO NOTHING;

-- ------------------------------------------------------------
-- categories
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#3B82F6',
  icon TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_user_id ON public.categories(user_id);
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

-- user_id NULL = categoría global de solo lectura
CREATE POLICY "Usuarios ven sus categorías y las globales"
  ON public.categories FOR SELECT USING (user_id IS NULL OR (SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios crean sus categorías"
  ON public.categories FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios actualizan sus categorías"
  ON public.categories FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios eliminan sus categorías"
  ON public.categories FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- ------------------------------------------------------------
-- todos
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.todos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  due_date TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_todos_user_id ON public.todos(user_id);
CREATE INDEX IF NOT EXISTS idx_todos_category_id ON public.todos(category_id);
CREATE INDEX IF NOT EXISTS idx_todos_user_status ON public.todos(user_id, status);
CREATE INDEX IF NOT EXISTS idx_todos_due_date ON public.todos(due_date) WHERE status <> 'completed';
ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios ven sus tareas"
  ON public.todos FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios crean sus tareas"
  ON public.todos FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios actualizan sus tareas"
  ON public.todos FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios eliminan sus tareas"
  ON public.todos FOR DELETE USING ((SELECT auth.uid()) = user_id);

CREATE TRIGGER todos_set_updated_at
  BEFORE UPDATE ON public.todos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------
-- subtasks (pertenecen a un todo; el dueño es el del todo)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subtasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  todo_id UUID REFERENCES public.todos(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subtasks_todo_id ON public.subtasks(todo_id);
ALTER TABLE public.subtasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios gestionan subtareas de sus tareas"
  ON public.subtasks FOR ALL
  USING (EXISTS (SELECT 1 FROM public.todos t WHERE t.id = todo_id AND t.user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.todos t WHERE t.id = todo_id AND t.user_id = (SELECT auth.uid())));

-- ------------------------------------------------------------
-- tags + todo_tags
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tags_user_id ON public.tags(user_id);
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios ven sus etiquetas"
  ON public.tags FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios crean sus etiquetas"
  ON public.tags FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios actualizan sus etiquetas"
  ON public.tags FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios eliminan sus etiquetas"
  ON public.tags FOR DELETE USING ((SELECT auth.uid()) = user_id);

CREATE TABLE IF NOT EXISTS public.todo_tags (
  todo_id UUID NOT NULL REFERENCES public.todos(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (todo_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_todo_tags_tag_id ON public.todo_tags(tag_id);
ALTER TABLE public.todo_tags ENABLE ROW LEVEL SECURITY;

-- Solo se puede enlazar una tarea propia con una etiqueta propia
CREATE POLICY "Usuarios gestionan etiquetas de sus tareas"
  ON public.todo_tags FOR ALL
  USING (EXISTS (SELECT 1 FROM public.todos t WHERE t.id = todo_id AND t.user_id = (SELECT auth.uid())))
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.todos t WHERE t.id = todo_id AND t.user_id = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.tags g WHERE g.id = tag_id AND g.user_id = (SELECT auth.uid()))
  );

-- ------------------------------------------------------------
-- notifications (las escribe la Edge Function de recordatorios con service role)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  todo_id UUID REFERENCES public.todos(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('reminder', 'due_soon', 'overdue', 'daily_summary')),
  scheduled_for TIMESTAMPTZ NOT NULL,
  sent BOOLEAN NOT NULL DEFAULT FALSE,
  sent_at TIMESTAMPTZ,
  email_subject TEXT,
  email_body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_todo_id ON public.notifications(todo_id);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios ven sus notificaciones"
  ON public.notifications FOR SELECT USING ((SELECT auth.uid()) = user_id);

-- ------------------------------------------------------------
-- Conversaciones con la IA (reservado para futuras features)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_id ON public.ai_conversations(user_id);
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios gestionan sus conversaciones"
  ON public.ai_conversations FOR ALL
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE TRIGGER ai_conversations_set_updated_at
  BEFORE UPDATE ON public.ai_conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_id ON public.ai_messages(conversation_id);
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios gestionan mensajes de sus conversaciones"
  ON public.ai_messages FOR ALL
  USING (EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = (SELECT auth.uid())));

CREATE TABLE IF NOT EXISTS public.ai_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  message_id UUID REFERENCES public.ai_messages(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('create_todo', 'update_todo', 'delete_todo', 'create_category', 'suggestion')),
  todo_id UUID REFERENCES public.todos(id) ON DELETE SET NULL,
  action_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_actions_conversation_id ON public.ai_actions(conversation_id);
CREATE INDEX IF NOT EXISTS idx_ai_actions_message_id ON public.ai_actions(message_id);
CREATE INDEX IF NOT EXISTS idx_ai_actions_todo_id ON public.ai_actions(todo_id);
ALTER TABLE public.ai_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios gestionan acciones de sus conversaciones"
  ON public.ai_actions FOR ALL
  USING (EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = (SELECT auth.uid())));
