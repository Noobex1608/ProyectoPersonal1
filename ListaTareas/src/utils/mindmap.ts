/**
 * Mapas mentales: la IA devuelve un árbol en JSON y aquí se convierte en
 * código Mermaid. Así el texto de cada nodo se limpia antes de dibujarlo y un
 * paréntesis o unas comillas de la IA ya no rompen el diagrama.
 */

export interface MindMapNode {
  label: string
  children: MindMapNode[]
}

export class MindMapFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MindMapFormatError'
  }
}

/** Niveles por debajo del tema central */
export const MAX_DEPTH = 3
export const MAX_CHILDREN = 8
export const MAX_NODES = 45
export const MAX_LABEL_LENGTH = 60

const LABEL_KEYS = ['label', 'tema', 'idea', 'titulo', 'title', 'name', 'nombre', 'text', 'texto']
const CHILDREN_KEYS = ['children', 'hijos', 'ramas', 'detalles', 'subtemas', 'nodes', 'items']

/**
 * Deja el texto de un nodo listo para Mermaid: quita Markdown y los caracteres
 * que Mermaid interpreta como forma de nodo, icono o cadena, y lo acorta.
 */
export function sanitizeLabel(raw: string): string {
  let text = raw
    .replace(/\*\*|__|`/g, '')
    .replace(/::/g, ':')
    .replace(/"/g, '')
    .replace(/[()[\]{}<>]/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.;:?!…])/g, '$1')
    .trim()
    // Un guion o viñeta al principio no aporta nada en un nodo
    .replace(/^[-*•·\s]+/, '')
    .replace(/[,;:\s]+$/, '')

  if (text.length > MAX_LABEL_LENGTH) {
    const cut = text.slice(0, MAX_LABEL_LENGTH - 1)
    const lastSpace = cut.lastIndexOf(' ')
    text = `${(lastSpace > MAX_LABEL_LENGTH / 2 ? cut.slice(0, lastSpace) : cut).trim()}…`
  }
  return text
}

function pickLabel(value: unknown): string {
  if (typeof value === 'string') return value
  if (!value || typeof value !== 'object') return ''
  const record = value as Record<string, unknown>
  for (const key of LABEL_KEYS) {
    if (typeof record[key] === 'string') return record[key] as string
  }
  return ''
}

function pickChildren(value: unknown): unknown[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return []
  const record = value as Record<string, unknown>
  for (const key of CHILDREN_KEYS) {
    if (Array.isArray(record[key])) return record[key] as unknown[]
  }
  return []
}

/**
 * Convierte cualquier objeto parecido a un árbol en un MindMapNode limpio y
 * acotado (profundidad, hijos por nodo y nodos totales).
 */
export function normalizeMindMap(value: unknown): MindMapNode {
  const rootLabel = sanitizeLabel(pickLabel(value))
  if (!rootLabel) throw new MindMapFormatError('El mapa no tiene tema central')

  let budget = MAX_NODES - 1

  // Recorrido en anchura: así, si hay que recortar, se pierden detalles y no ramas principales
  const root: MindMapNode = { label: rootLabel, children: [] }
  let level: Array<{ node: MindMapNode; source: unknown }> = [{ node: root, source: value }]
  for (let depth = 1; depth <= MAX_DEPTH && level.length > 0 && budget > 0; depth++) {
    const next: typeof level = []
    for (const { node, source } of level) {
      const seen = new Set<string>()
      for (const child of pickChildren(source)) {
        if (budget <= 0 || node.children.length >= MAX_CHILDREN) break
        const label = sanitizeLabel(pickLabel(child))
        const key = label.toLocaleLowerCase('es')
        if (!label || seen.has(key)) continue
        seen.add(key)
        const childNode: MindMapNode = { label, children: [] }
        node.children.push(childNode)
        next.push({ node: childNode, source: child })
        budget--
      }
    }
    level = next
  }

  if (root.children.length === 0) throw new MindMapFormatError('El mapa no tiene ramas')
  return root
}

/** Saca el árbol del texto de la IA aunque venga envuelto en ```json o con texto alrededor */
export function parseMindMapResponse(raw: string): MindMapNode {
  const text = raw.replace(/```(?:json)?/gi, '').trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) throw new MindMapFormatError('La respuesta no contiene un árbol JSON')

  let data: unknown
  try {
    data = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new MindMapFormatError('El árbol JSON de la IA está mal formado')
  }
  return normalizeMindMap(data)
}

/** Id de cada nodo según su posición: «0» es el tema central, «0_2_1» el 2.º hijo del 3.er hijo */
export function childPath(parent: string, index: number): string {
  return `${parent}_${index}`
}

export const ROOT_PATH = '0'

/** Busca un nodo por su id de posición */
export function nodeAtPath(tree: MindMapNode, path: string): MindMapNode | null {
  const parts = path.split('_').map(Number)
  if (parts[0] !== 0) return null
  let node: MindMapNode | undefined = tree
  for (const index of parts.slice(1)) {
    node = node?.children[index]
    if (!node) return null
  }
  return node
}

/** Ids de las ramas principales que tienen detalles (las que se pliegan con «Plegar todo») */
export function foldableBranches(tree: MindMapNode): string[] {
  return tree.children.flatMap((child, i) => (child.children.length ? [childPath(ROOT_PATH, i)] : []))
}

/**
 * Ids de los nodos visibles en el mismo orden en que se escriben en Mermaid.
 * Mermaid numera los nodos dibujados (node_0, node_1…) en ese orden, así que
 * el n-ésimo nodo del SVG es el n-ésimo id de esta lista.
 */
export function visibleNodePaths(tree: MindMapNode, collapsed: ReadonlySet<string> = new Set()): string[] {
  const paths = [ROOT_PATH]
  const walk = (node: MindMapNode, path: string) => {
    node.children.forEach((child, index) => {
      const id = childPath(path, index)
      paths.push(id)
      if (!collapsed.has(id)) walk(child, id)
    })
  }
  walk(tree, ROOT_PATH)
  return paths
}

/** Etiquetas desde el tema central hasta el nodo (sin incluirlo): el contexto de un concepto */
export function ancestorLabels(tree: MindMapNode, path: string): string[] {
  const parts = path.split('_').slice(1).map(Number)
  const labels: string[] = []
  let node: MindMapNode | undefined = tree
  for (const index of parts) {
    if (!node) break
    labels.push(node.label)
    node = node.children[index]
  }
  return labels
}

/**
 * Genera el código Mermaid: tema en círculo, ramas en caja y detalles
 * redondeados. Cada nodo lleva su id de posición (n0_1_2) para poder
 * reconocerlo al tocarlo, y las ramas plegadas indican cuántas ideas ocultan.
 */
export function mindMapToMermaid(tree: MindMapNode, collapsed: ReadonlySet<string> = new Set()): string {
  const lines = ['mindmap', `  n${ROOT_PATH}((${tree.label}))`]

  const walk = (node: MindMapNode, path: string, depth: number) => {
    node.children.forEach((child, index) => {
      const id = childPath(path, index)
      const hidden = collapsed.has(id) ? countMindMapNodes(child) - 1 : 0
      const label = hidden > 0 ? `${child.label} · ${hidden} más` : child.label
      const shape = depth === 1 ? `[${label}]` : `(${label})`
      lines.push(`${'  '.repeat(depth + 1)}n${id}${shape}`)
      if (!hidden) walk(child, id, depth + 1)
    })
  }
  walk(tree, ROOT_PATH, 1)

  return lines.join('\n')
}

export function countMindMapNodes(tree: MindMapNode): number {
  return 1 + tree.children.reduce((sum, child) => sum + countMindMapNodes(child), 0)
}

/**
 * Clave con la que se guarda un mapa: el tema o el nombre del PDF sin
 * mayúsculas, tildes ni espacios sobrantes, para que «Fotosíntesis » y
 * «fotosintesis» abran el mismo mapa.
 */
export function mindMapSourceKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300)
}

/** Árbol leído de la base de datos: se vuelve a limpiar por si se guardó con otra versión */
export function mindMapFromStored(value: unknown): MindMapNode | null {
  try {
    return normalizeMindMap(value)
  } catch {
    return null
  }
}
