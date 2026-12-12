import { describe, expect, it } from 'vitest'
import {
  MAX_CHILDREN,
  MAX_DEPTH,
  MAX_LABEL_LENGTH,
  MAX_NODES,
  MindMapFormatError,
  ROOT_PATH,
  ancestorLabels,
  countMindMapNodes,
  foldableBranches,
  mindMapFromStored,
  mindMapSourceKey,
  nodeAtPath,
  visibleNodePaths,
  mindMapToMermaid,
  normalizeMindMap,
  parseMindMapResponse,
  sanitizeLabel,
  type MindMapNode
} from './mindmap'

function depthOf(node: MindMapNode): number {
  return node.children.length ? 1 + Math.max(...node.children.map(depthOf)) : 0
}

describe('sanitizeLabel', () => {
  it('quita los caracteres que Mermaid lee como forma de nodo o cadena', () => {
    expect(sanitizeLabel('Glucosa (C6H12O6)')).toBe('Glucosa C6H12O6')
    expect(sanitizeLabel('Tipos [A] y {B}')).toBe('Tipos A y B')
    expect(sanitizeLabel('Ley "de Ohm"')).toBe('Ley de Ohm')
    expect(sanitizeLabel('¿Qué es la "Fotosíntesis"? (plantas)')).toBe('¿Qué es la Fotosíntesis? plantas')
    expect(sanitizeLabel('icono::icon(fa fa-book)')).toBe('icono:icon fa fa-book')
  })

  it('quita Markdown, viñetas y espacios sobrantes', () => {
    expect(sanitizeLabel('  - **Mitosis**  \n en fases: ')).toBe('Mitosis en fases')
  })

  it('acorta los textos largos por una palabra', () => {
    const label = sanitizeLabel('palabra '.repeat(20))
    expect(label.length).toBeLessThanOrEqual(MAX_LABEL_LENGTH)
    expect(label.endsWith('…')).toBe(true)
    expect(label).not.toMatch(/ …$/)
  })
})

describe('parseMindMapResponse', () => {
  it('lee el JSON aunque venga en un bloque de código con texto alrededor', () => {
    const raw = 'Aquí tienes:\n```json\n{"label":"Fotosíntesis","children":[{"label":"Proceso","children":[{"label":"Luz solar"}]}]}\n```'
    expect(parseMindMapResponse(raw)).toEqual({
      label: 'Fotosíntesis',
      children: [{ label: 'Proceso', children: [{ label: 'Luz solar', children: [] }] }]
    })
  })

  it('acepta claves en español y hojas como texto', () => {
    const tree = parseMindMapResponse('{"tema":"Célula","ramas":[{"idea":"Partes","detalles":["Núcleo","Membrana"]}]}')
    expect(tree.children[0]).toEqual({
      label: 'Partes',
      children: [
        { label: 'Núcleo', children: [] },
        { label: 'Membrana', children: [] }
      ]
    })
  })

  it('falla con un error de formato si no hay JSON o no hay ramas', () => {
    expect(() => parseMindMapResponse('mindmap\n  root((x))')).toThrow(MindMapFormatError)
    expect(() => parseMindMapResponse('{"label": "Solo", "children": [}')).toThrow(MindMapFormatError)
    expect(() => parseMindMapResponse('{"label": "Solo", "children": []}')).toThrow(MindMapFormatError)
    expect(() => parseMindMapResponse('{"children": [{"label": "x"}]}')).toThrow(MindMapFormatError)
  })
})

describe('normalizeMindMap', () => {
  it('limita profundidad, hijos por nodo y nodos totales', () => {
    const deep = (n: number): unknown => ({ label: `nivel ${n}`, children: n < 8 ? [deep(n + 1)] : [] })
    expect(depthOf(normalizeMindMap(deep(0)))).toBe(MAX_DEPTH)

    const wide = { label: 'Raíz', children: Array.from({ length: 20 }, (_, i) => ({ label: `Rama ${i}` })) }
    expect(normalizeMindMap(wide).children).toHaveLength(MAX_CHILDREN)

    const huge = {
      label: 'Raíz',
      children: Array.from({ length: 8 }, (_, i) => ({
        label: `Rama ${i}`,
        children: Array.from({ length: 8 }, (_, j) => ({ label: `Detalle ${i}.${j}` }))
      }))
    }
    const tree = normalizeMindMap(huge)
    expect(countMindMapNodes(tree)).toBe(MAX_NODES)
    // Al recortar se conservan todas las ramas principales
    expect(tree.children).toHaveLength(8)
  })

  it('descarta nodos vacíos y repetidos', () => {
    const tree = normalizeMindMap({ label: 'Raíz', children: [{ label: 'A' }, { label: '  ' }, { label: 'a' }, { label: 'B' }] })
    expect(tree.children.map(c => c.label)).toEqual(['A', 'B'])
  })
})

describe('mindMapToMermaid', () => {
  const tree = normalizeMindMap({
    label: 'Fotosíntesis (plantas)',
    children: [
      { label: 'Proceso', children: [{ label: 'Luz solar', children: [{ label: 'Energía' }] }] },
      { label: 'Productos', children: [{ label: 'Oxígeno' }] }
    ]
  })

  it('construye el código con un id de posición por nodo y la sangría de cada nivel', () => {
    expect(mindMapToMermaid(tree)).toBe(
      [
        'mindmap',
        '  n0((Fotosíntesis plantas))',
        '    n0_0[Proceso]',
        '      n0_0_0(Luz solar)',
        '        n0_0_0_0(Energía)',
        '    n0_1[Productos]',
        '      n0_1_0(Oxígeno)'
      ].join('\n')
    )
  })

  it('oculta las ramas plegadas e indica cuántas ideas guardan', () => {
    expect(mindMapToMermaid(tree, new Set(['0_0']))).toBe(
      ['mindmap', '  n0((Fotosíntesis plantas))', '    n0_0[Proceso · 2 más]', '    n0_1[Productos]', '      n0_1_0(Oxígeno)'].join('\n')
    )
  })

  it('lista los nodos visibles en el mismo orden en que Mermaid los dibuja', () => {
    for (const collapsed of [new Set<string>(), new Set(['0_0']), new Set(['0_0_0', '0_1'])]) {
      const ids = mindMapToMermaid(tree, collapsed)
        .split('\n')
        .slice(1)
        .map(line => line.trim().match(/^n([\d_]+)/)?.[1])
      expect(visibleNodePaths(tree, collapsed)).toEqual(ids)
    }
  })
})

describe('navegar por el árbol', () => {
  const tree = normalizeMindMap({
    label: 'Célula',
    children: [{ label: 'Partes', children: [{ label: 'Núcleo', children: [{ label: 'ADN' }] }] }, { label: 'Tipos' }]
  })

  it('encuentra un nodo por su id y sus ramas superiores', () => {
    expect(nodeAtPath(tree, '0_0_0')?.label).toBe('Núcleo')
    expect(nodeAtPath(tree, '0_5')).toBeNull()
    expect(ancestorLabels(tree, '0_0_0_0')).toEqual(['Célula', 'Partes', 'Núcleo'])
    expect(ancestorLabels(tree, ROOT_PATH)).toEqual([])
  })

  it('solo se pliegan las ramas principales con detalles', () => {
    expect(foldableBranches(tree)).toEqual(['0_0'])
  })
})

describe('mindMapSourceKey', () => {
  it('ignora mayúsculas, tildes y espacios sobrantes', () => {
    expect(mindMapSourceKey('  Fotosíntesis   en PLANTAS ')).toBe('fotosintesis en plantas')
    expect(mindMapSourceKey('Apuntes_Tema 3.pdf')).toBe('apuntes_tema 3.pdf')
  })

  it('vuelve a limpiar un árbol guardado y descarta los que no valen', () => {
    expect(mindMapFromStored({ label: 'A', children: [{ label: 'B (x)' }] })).toEqual({
      label: 'A',
      children: [{ label: 'B x', children: [] }]
    })
    expect(mindMapFromStored(null)).toBeNull()
  })
})
