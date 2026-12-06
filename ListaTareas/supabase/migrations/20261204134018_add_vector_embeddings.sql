-- Migración para agregar soporte de embeddings vectoriales (RAG)
-- Reduce consumo de tokens usando búsqueda vectorial

-- ====================================
-- 1. Habilitar extensión pgvector
-- ====================================
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- ====================================
-- 2. Tabla: pdf_chunks
-- Almacena chunks de texto de PDFs con sus embeddings
-- ====================================
CREATE TABLE IF NOT EXISTS pdf_chunks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID REFERENCES study_sessions(id) ON DELETE CASCADE,
  pdf_name VARCHAR(255) NOT NULL,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding vector(768), -- Dimensión de text-embedding-004
  token_count INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc', NOW())
);

-- Índices para pdf_chunks
CREATE INDEX IF NOT EXISTS idx_pdf_chunks_user_id ON pdf_chunks(user_id);
CREATE INDEX IF NOT EXISTS idx_pdf_chunks_session_id ON pdf_chunks(session_id);
CREATE INDEX IF NOT EXISTS idx_pdf_chunks_pdf_name ON pdf_chunks(pdf_name);

-- Índice HNSW para búsqueda vectorial eficiente
CREATE INDEX IF NOT EXISTS idx_pdf_chunks_embedding ON pdf_chunks 
USING hnsw (embedding vector_cosine_ops);

-- RLS para pdf_chunks
ALTER TABLE pdf_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuarios pueden ver sus propios chunks"
  ON pdf_chunks FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Usuarios pueden insertar sus propios chunks"
  ON pdf_chunks FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuarios pueden eliminar sus propios chunks"
  ON pdf_chunks FOR DELETE
  USING (auth.uid() = user_id);

-- ====================================
-- 3. Función: búsqueda de similaridad
-- ====================================
CREATE OR REPLACE FUNCTION match_pdf_chunks(
  query_embedding vector(768),
  match_user_id UUID,
  match_pdf_name VARCHAR(255) DEFAULT NULL,
  match_threshold FLOAT DEFAULT 0.7,
  match_count INT DEFAULT 5
)
RETURNS TABLE (
  id UUID,
  content TEXT,
  chunk_index INTEGER,
  similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    pdf_chunks.id,
    pdf_chunks.content,
    pdf_chunks.chunk_index,
    1 - (pdf_chunks.embedding <=> query_embedding) AS similarity
  FROM pdf_chunks
  WHERE 
    pdf_chunks.user_id = match_user_id
    AND (match_pdf_name IS NULL OR pdf_chunks.pdf_name = match_pdf_name)
    AND 1 - (pdf_chunks.embedding <=> query_embedding) > match_threshold
  ORDER BY pdf_chunks.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- ====================================
-- 4. Agregar campo para metadata de RAG
-- ====================================
ALTER TABLE study_sessions 
ADD COLUMN IF NOT EXISTS uses_rag BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS total_chunks INTEGER DEFAULT 0;

COMMENT ON COLUMN study_sessions.uses_rag IS 'Indica si la sesión usa RAG para optimizar tokens';
COMMENT ON COLUMN study_sessions.total_chunks IS 'Número total de chunks generados del PDF';
