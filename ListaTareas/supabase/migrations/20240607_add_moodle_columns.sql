-- Migración: Agregar soporte para integración con Moodle
-- Fecha: 2024-06-07
-- Descripción: Agrega columnas para almacenar la URL del calendario iCal de Moodle
--              y el UID único de las tareas importadas desde Moodle

-- Agregar columna moodle_ical_url a la tabla profiles
ALTER TABLE profiles 
ADD COLUMN IF NOT EXISTS moodle_ical_url TEXT;

-- Agregar comentario descriptivo
COMMENT ON COLUMN profiles.moodle_ical_url IS 'URL del calendario iCal de Moodle para sincronización de tareas';

-- Agregar columna moodle_uid a la tabla todos
ALTER TABLE todos 
ADD COLUMN IF NOT EXISTS moodle_uid TEXT;

-- Agregar comentario descriptivo
COMMENT ON COLUMN todos.moodle_uid IS 'UID único del evento de Moodle para evitar duplicados durante la sincronización';

-- Crear índice para búsquedas rápidas por moodle_uid
CREATE INDEX IF NOT EXISTS idx_todos_moodle_uid ON todos(moodle_uid) WHERE moodle_uid IS NOT NULL;

-- Permitir que el usuario pueda actualizar su propia moodle_ical_url
-- (Esto asume que ya tienes RLS habilitado y políticas configuradas)
