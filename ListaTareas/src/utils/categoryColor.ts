// Colores de categoría: el color del usuario nunca va como fondo pleno bajo texto.
// Se usa como tinte suave de fondo y, oscurecido, para la inicial o el icono.

export const CATEGORY_SWATCHES = [
  { value: '#F06543', name: 'Tomate' },
  { value: '#F09D51', name: 'Arena' },
  { value: '#D9A21B', name: 'Mostaza' },
  { value: '#6BA368', name: 'Hoja' },
  { value: '#2A9D8F', name: 'Verde azulado' },
  { value: '#3D7EA6', name: 'Mar' },
  { value: '#6C63A8', name: 'Lavanda' },
  { value: '#C2577A', name: 'Frambuesa' },
  { value: '#8D6E63', name: 'Cacao' },
  { value: '#5F6B73', name: 'Pizarra' }
] as const

export function tileStyle(color: string) {
  return {
    backgroundColor: `color-mix(in srgb, ${color} 16%, var(--tile-base))`,
    color: `color-mix(in srgb, ${color} 62%, var(--tile-ink-base))`
  }
}
