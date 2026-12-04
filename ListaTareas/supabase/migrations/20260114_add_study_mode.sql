-- Migración para el Modo Estudio
-- Crear tablas necesarias para gestionar sesiones de estudio, PDFs y exámenes

-- ====================================
-- Tabla: study_sessions
-- Almacena sesiones de estudio (libre o con PDF)
-- ====================================
CREATE TABLE IF NOT EXISTS study_sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (type IN ('free', 'pdf')),
  topic VARCHAR(255) NOT NULL,
  content JSONB NOT NULL,
  pdf_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW()),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- Índices para study_sessions
CREATE INDEX IF NOT EXISTS idx_study_sessions_user_id ON study_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_study_sessions_type ON study_sessions(type);
CREATE INDEX IF NOT EXISTS idx_study_sessions_created_at ON study_sessions(created_at DESC);

-- RLS para study_sessions
ALTER TABLE study_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios pueden ver sus propias sesiones de estudio"
  ON study_sessions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Usuarios pueden crear sus propias sesiones de estudio"
  ON study_sessions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuarios pueden actualizar sus propias sesiones de estudio"
  ON study_sessions FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Usuarios pueden eliminar sus propias sesiones de estudio"
  ON study_sessions FOR DELETE
  USING (auth.uid() = user_id);

-- ====================================
-- Tabla: exams
-- Almacena exámenes generados
-- ====================================
CREATE TABLE IF NOT EXISTS exams (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic VARCHAR(255) NOT NULL,
  source VARCHAR(20) NOT NULL CHECK (source IN ('free', 'pdf')),
  questions JSONB NOT NULL,
  total_points INTEGER NOT NULL DEFAULT 0,
  time_limit INTEGER, -- en minutos
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- Índices para exams
CREATE INDEX IF NOT EXISTS idx_exams_user_id ON exams(user_id);
CREATE INDEX IF NOT EXISTS idx_exams_source ON exams(source);
CREATE INDEX IF NOT EXISTS idx_exams_created_at ON exams(created_at DESC);

-- RLS para exams
ALTER TABLE exams ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios pueden ver sus propios exámenes"
  ON exams FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Usuarios pueden crear sus propios exámenes"
  ON exams FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuarios pueden eliminar sus propios exámenes"
  ON exams FOR DELETE
  USING (auth.uid() = user_id);

-- ====================================
-- Tabla: exam_results
-- Almacena resultados de exámenes completados
-- ====================================
CREATE TABLE IF NOT EXISTS exam_results (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exam_id UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  percentage INTEGER NOT NULL,
  correct_answers INTEGER NOT NULL,
  incorrect_answers INTEGER NOT NULL,
  details JSONB NOT NULL,
  completed_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- Índices para exam_results
CREATE INDEX IF NOT EXISTS idx_exam_results_user_id ON exam_results(user_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_exam_id ON exam_results(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_completed_at ON exam_results(completed_at DESC);

-- RLS para exam_results
ALTER TABLE exam_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios pueden ver sus propios resultados"
  ON exam_results FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Usuarios pueden crear sus propios resultados"
  ON exam_results FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- ====================================
-- Storage Bucket: study-pdfs
-- Almacena los archivos PDF subidos
-- ====================================
-- Este comando debe ejecutarse en Supabase Dashboard > Storage
-- INSERT INTO storage.buckets (id, name, public)
-- VALUES ('study-pdfs', 'study-pdfs', false);

-- RLS Policies para el bucket (ejecutar después de crear el bucket)
-- CREATE POLICY "Los usuarios pueden subir sus propios PDFs"
--   ON storage.objects FOR INSERT
--   WITH CHECK (bucket_id = 'study-pdfs' AND auth.uid()::text = (storage.foldername(name))[1]);

-- CREATE POLICY "Los usuarios pueden ver sus propios PDFs"
--   ON storage.objects FOR SELECT
--   USING (bucket_id = 'study-pdfs' AND auth.uid()::text = (storage.foldername(name))[1]);

-- CREATE POLICY "Los usuarios pueden actualizar sus propios PDFs"
--   ON storage.objects FOR UPDATE
--   USING (bucket_id = 'study-pdfs' AND auth.uid()::text = (storage.foldername(name))[1]);

-- CREATE POLICY "Los usuarios pueden eliminar sus propios PDFs"
--   ON storage.objects FOR DELETE
--   USING (bucket_id = 'study-pdfs' AND auth.uid()::text = (storage.foldername(name))[1]);

-- ====================================
-- Funciones de ayuda
-- ====================================

-- Función para actualizar updated_at automáticamente
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = TIMEZONE('utc', NOW());
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger para study_sessions
DROP TRIGGER IF EXISTS update_study_sessions_updated_at ON study_sessions;
CREATE TRIGGER update_study_sessions_updated_at
  BEFORE UPDATE ON study_sessions
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ====================================
-- Vistas útiles
-- ====================================

-- Vista: Estadísticas de estudio por usuario
CREATE OR REPLACE VIEW study_statistics AS
SELECT 
  user_id,
  COUNT(DISTINCT id) as total_sessions,
  COUNT(DISTINCT CASE WHEN type = 'free' THEN id END) as free_sessions,
  COUNT(DISTINCT CASE WHEN type = 'pdf' THEN id END) as pdf_sessions,
  COUNT(DISTINCT DATE(created_at)) as study_days,
  MAX(created_at) as last_study_date
FROM study_sessions
GROUP BY user_id;

-- Vista: Estadísticas de exámenes por usuario
CREATE OR REPLACE VIEW exam_statistics AS
SELECT 
  er.user_id,
  COUNT(DISTINCT er.exam_id) as total_exams_taken,
  ROUND(AVG(er.percentage), 2) as average_score,
  MAX(er.percentage) as best_score,
  MIN(er.percentage) as worst_score,
  SUM(er.correct_answers) as total_correct_answers,
  SUM(er.incorrect_answers) as total_incorrect_answers,
  MAX(er.completed_at) as last_exam_date
FROM exam_results er
GROUP BY er.user_id;

-- ====================================
-- Comentarios en las tablas
-- ====================================

COMMENT ON TABLE study_sessions IS 'Almacena sesiones de estudio, tanto de temas libres como de análisis de PDFs';
COMMENT ON TABLE exams IS 'Almacena exámenes generados por IA basados en contenido de estudio';
COMMENT ON TABLE exam_results IS 'Almacena resultados de exámenes completados por los usuarios';

COMMENT ON COLUMN study_sessions.type IS 'Tipo de sesión: free (estudio libre) o pdf (análisis de PDF)';
COMMENT ON COLUMN study_sessions.content IS 'Contenido JSON con la explicación y análisis generado por IA';
COMMENT ON COLUMN study_sessions.pdf_url IS 'URL del PDF almacenado en Supabase Storage (solo para type=pdf)';

COMMENT ON COLUMN exams.source IS 'Origen del examen: free (tema libre) o pdf (basado en PDF)';
COMMENT ON COLUMN exams.questions IS 'Array JSON con las preguntas del examen';
COMMENT ON COLUMN exams.time_limit IS 'Tiempo límite en minutos para completar el examen';

COMMENT ON COLUMN exam_results.details IS 'Array JSON con detalles de cada respuesta (correcta/incorrecta, puntos, etc.)';
