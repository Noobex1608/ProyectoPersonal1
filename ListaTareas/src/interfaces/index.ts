import type { Database } from './database.types'
import type { TodoReminder } from '../utils/reminders'

type Tables = Database['public']['Tables']

// La base guarda estas columnas como texto con un CHECK, así que los tipos generados
// las dejan como `string`. Aquí se restringen a los valores que acepta cada CHECK.
export type Priority = 'low' | 'medium' | 'high' | 'urgent'
export type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled'
export type NotificationType = 'reminder' | 'due_soon' | 'overdue' | 'daily_summary'

/** Sustituye en T los tipos de las claves que también están en U. */
type Override<T, U> = Omit<T, keyof U> & U

export type Profile = Tables['profiles']['Row']
export type ProfileInsert = Tables['profiles']['Insert']
export type ProfileUpdate = Tables['profiles']['Update']

export type Category = Tables['categories']['Row']
export type CategoryInsert = Tables['categories']['Insert']
export type CategoryUpdate = Tables['categories']['Update']

// reminders es jsonb en la base: aquí, la lista que valida valid_todo_reminders (utils/reminders)
export type Todo = Override<Tables['todos']['Row'], { priority: Priority; status: TodoStatus; reminders: TodoReminder[] }>
export type TodoInsert = Override<Tables['todos']['Insert'], { priority?: Priority; status?: TodoStatus; reminders?: TodoReminder[] }>
export type TodoUpdate = Override<Tables['todos']['Update'], { priority?: Priority; status?: TodoStatus; reminders?: TodoReminder[] }>

export type Subtask = Tables['subtasks']['Row']
export type SubtaskInsert = Tables['subtasks']['Insert']
export type SubtaskUpdate = Tables['subtasks']['Update']

export type Tag = Tables['tags']['Row']
export type TagInsert = Tables['tags']['Insert']
export type TagUpdate = Tables['tags']['Update']

export type TodoTag = Tables['todo_tags']['Row']

export type Notification = Override<Tables['notifications']['Row'], { type: NotificationType }>
export type NotificationInsert = Override<Tables['notifications']['Insert'], { type: NotificationType }>
export type NotificationUpdate = Override<Tables['notifications']['Update'], { type?: NotificationType }>

export type AIConversation = Tables['ai_conversations']['Row']
export type AIMessage = Tables['ai_messages']['Row']
export type AIAction = Tables['ai_actions']['Row']

// Extended types with relations
export interface TodoWithRelations extends Todo {
  category?: Category
  subtasks?: Subtask[]
  tags?: Tag[]
}

export interface CategoryWithCount extends Category {
  todo_count?: number
}

