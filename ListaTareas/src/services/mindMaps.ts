/**
 * Mapas mentales guardados en Supabase (tabla mind_maps). Guardar es un
 * extra: si falla (sin conexión, tabla sin crear…) el mapa se sigue viendo.
 */

import { supabase } from '@/lib/supabase'
import type { Json } from '@/interfaces/database.types'
import { mindMapFromStored, mindMapSourceKey, type MindMapNode } from '@/utils/mindmap'

export type MindMapSourceType = 'topic' | 'pdf'

export interface SavedMindMap {
  id: string
  source: MindMapSourceType
  sourceKey: string
  title: string
  tree: MindMapNode
  updatedAt: string
}

export const SAVED_MIND_MAPS_LIMIT = 30

interface MindMapRow {
  id: string
  source: string
  source_key: string
  title: string
  tree: Json
  updated_at: string
}

function fromRow(row: MindMapRow): SavedMindMap | null {
  const tree = mindMapFromStored(row.tree)
  if (!tree) return null
  return {
    id: row.id,
    source: row.source === 'pdf' ? 'pdf' : 'topic',
    sourceKey: row.source_key,
    title: row.title,
    tree,
    updatedAt: row.updated_at
  }
}

const COLUMNS = 'id, source, source_key, title, tree, updated_at'

export async function findSavedMindMap(source: MindMapSourceType, text: string): Promise<SavedMindMap | null> {
  const { data, error } = await supabase
    .from('mind_maps')
    .select(COLUMNS)
    .eq('source', source)
    .eq('source_key', mindMapSourceKey(text))
    .maybeSingle()
  if (error) throw error
  return data ? fromRow(data) : null
}

/** Guarda el mapa o reemplaza el que hubiera para el mismo tema o PDF */
export async function saveMindMap(
  source: MindMapSourceType,
  text: string,
  title: string,
  tree: MindMapNode
): Promise<SavedMindMap | null> {
  const { data, error } = await supabase
    .from('mind_maps')
    .upsert(
      {
        source,
        source_key: mindMapSourceKey(text),
        title: title.trim().slice(0, 200) || tree.label,
        tree: tree as unknown as Json
      },
      { onConflict: 'user_id,source,source_key' }
    )
    .select(COLUMNS)
    .single()
  if (error) throw error
  return fromRow(data)
}

export async function listSavedMindMaps(): Promise<SavedMindMap[]> {
  const { data, error } = await supabase
    .from('mind_maps')
    .select(COLUMNS)
    .order('updated_at', { ascending: false })
    .limit(SAVED_MIND_MAPS_LIMIT)
  if (error) throw error
  return (data ?? []).map(fromRow).filter((m): m is SavedMindMap => m !== null)
}

export async function deleteSavedMindMap(id: string): Promise<void> {
  const { error } = await supabase.from('mind_maps').delete().eq('id', id)
  if (error) throw error
}
