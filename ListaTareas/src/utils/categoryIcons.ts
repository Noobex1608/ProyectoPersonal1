// Iconos de categoría: en la base de datos se guarda la clave (p. ej. «academic-cap»).
// Las categorías antiguas pueden tener un emoji guardado: se sigue mostrando tal cual.
import type { Component } from 'vue'
import {
  AcademicCapIcon,
  BookOpenIcon,
  PencilIcon,
  CalculatorIcon,
  VariableIcon,
  BeakerIcon,
  LightBulbIcon,
  GlobeEuropeAfricaIcon,
  LanguageIcon,
  CodeBracketIcon,
  ComputerDesktopIcon,
  PaintBrushIcon,
  MusicalNoteIcon,
  CameraIcon,
  ScaleIcon,
  BanknotesIcon,
  BriefcaseIcon,
  UsersIcon,
  HomeIcon,
  HeartIcon,
  TrophyIcon,
  ShoppingCartIcon,
  RocketLaunchIcon
} from '@heroicons/vue/24/outline'

export interface CategoryIconOption {
  key: string
  name: string
  component: Component
}

export const CATEGORY_ICONS: CategoryIconOption[] = [
  { key: 'academic-cap', name: 'Estudios', component: AcademicCapIcon },
  { key: 'book-open', name: 'Lectura', component: BookOpenIcon },
  { key: 'pencil', name: 'Escritura', component: PencilIcon },
  { key: 'calculator', name: 'Matemáticas', component: CalculatorIcon },
  { key: 'variable', name: 'Fórmulas', component: VariableIcon },
  { key: 'beaker', name: 'Ciencias', component: BeakerIcon },
  { key: 'light-bulb', name: 'Ideas', component: LightBulbIcon },
  { key: 'globe', name: 'Geografía', component: GlobeEuropeAfricaIcon },
  { key: 'language', name: 'Idiomas', component: LanguageIcon },
  { key: 'code-bracket', name: 'Programación', component: CodeBracketIcon },
  { key: 'computer-desktop', name: 'Informática', component: ComputerDesktopIcon },
  { key: 'paint-brush', name: 'Arte', component: PaintBrushIcon },
  { key: 'musical-note', name: 'Música', component: MusicalNoteIcon },
  { key: 'camera', name: 'Fotografía', component: CameraIcon },
  { key: 'scale', name: 'Derecho', component: ScaleIcon },
  { key: 'banknotes', name: 'Economía', component: BanknotesIcon },
  { key: 'briefcase', name: 'Trabajo', component: BriefcaseIcon },
  { key: 'users', name: 'Grupo', component: UsersIcon },
  { key: 'home', name: 'Casa', component: HomeIcon },
  { key: 'heart', name: 'Salud', component: HeartIcon },
  { key: 'trophy', name: 'Deporte', component: TrophyIcon },
  { key: 'shopping-cart', name: 'Compras', component: ShoppingCartIcon },
  { key: 'rocket-launch', name: 'Proyectos', component: RocketLaunchIcon }
]

const BY_KEY = new Map(CATEGORY_ICONS.map(icon => [icon.key, icon]))

export function findCategoryIcon(value: string | null | undefined): CategoryIconOption | null {
  return value ? BY_KEY.get(value) ?? null : null
}

// Emoji guardado por una versión anterior (cualquier valor que no sea una clave conocida)
export function legacyEmoji(value: string | null | undefined): string | null {
  return value && !BY_KEY.has(value) ? value : null
}
