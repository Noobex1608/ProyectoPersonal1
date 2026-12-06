<template>
  <section class="cal" aria-labelledby="cal-title">
    <header class="cal-head">
      <div class="cal-nav">
        <button type="button" class="icon-btn" aria-label="Mes anterior" @click="shift(-1)">
          <ChevronLeftIcon aria-hidden="true" />
        </button>
        <h2 id="cal-title" class="cal-title" aria-live="polite">{{ monthLabel }}</h2>
        <button type="button" class="icon-btn" aria-label="Mes siguiente" @click="shift(1)">
          <ChevronRightIcon aria-hidden="true" />
        </button>
      </div>
      <button v-if="!showingCurrent" type="button" class="today-btn" @click="goToday">Hoy</button>
    </header>

    <div class="grid" role="grid" :aria-labelledby="'cal-title'">
      <div class="weekdays" role="row">
        <span v-for="name in WEEKDAYS" :key="name" role="columnheader" class="weekday">
          <abbr :title="name">{{ name.slice(0, 1) }}</abbr>
        </span>
      </div>

      <div v-for="week in weeks" :key="week.key" class="week" :class="{ 'is-busy': week.busy }" role="row">
        <p v-if="week.busy" class="week-flag">Semana cargada · {{ week.count }} entregas</p>
        <div class="week-days">
          <button
            v-for="day in week.days"
            :key="day.key"
            type="button"
            role="gridcell"
            class="day"
            :class="[
              `load-${day.load}`,
              { 'is-out': !day.inMonth, 'is-today': day.isToday, 'is-past': day.isPast, 'is-selected': day.key === selectedKey }
            ]"
            :aria-label="dayLabel(day)"
            :aria-selected="day.key === selectedKey"
            @click="selectedKey = day.key"
          >
            <span class="day-num">{{ day.date.getDate() }}</span>
            <!-- Escritorio: títulos; teléfono: puntos de color -->
            <span v-if="day.items.length" class="day-items" aria-hidden="true">
              <span
                v-for="todo in day.items.slice(0, 2)"
                :key="todo.id"
                class="chip"
                :style="{ '--cat': todo.category?.color ?? 'var(--color-gray-400)' }"
              >{{ todo.title }}</span>
              <span v-if="day.items.length > 2" class="chip-more">+{{ day.items.length - 2 }}</span>
            </span>
            <span v-if="day.items.length" class="day-dots" aria-hidden="true">
              <span
                v-for="todo in day.items.slice(0, 3)"
                :key="todo.id"
                class="dot"
                :style="{ background: todo.category?.color ?? 'var(--color-gray-400)' }"
              ></span>
            </span>
          </button>
        </div>
      </div>
    </div>

    <p class="legend">
      <span class="legend-swatch load-medium" aria-hidden="true"></span> 2 entregas
      <span class="legend-swatch load-busy" aria-hidden="true"></span> {{ BUSY_DAY }} o más: día cargado
    </p>

    <section v-if="selectedDay" class="agenda" aria-labelledby="agenda-title">
      <div class="agenda-head">
        <h3 id="agenda-title">{{ selectedLabel }}</h3>
        <button type="button" class="add-btn" @click="emit('create', selectedDay.key)">
          <PlusIcon class="add-icon" aria-hidden="true" />
          Añadir
        </button>
      </div>
      <ul v-if="selectedDay.items.length" class="agenda-rows">
        <TaskRow
          v-for="todo in selectedDay.items"
          :key="todo.id"
          :todo="todo"
          @toggle="(id: string) => emit('toggle', id)"
          @edit="(t: TodoWithRelations) => emit('edit', t)"
          @delete="(id: string) => emit('delete', id)"
        />
      </ul>
      <p v-else class="agenda-empty">No tienes entregas este día.</p>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { addMonths, format, isSameMonth, startOfMonth } from 'date-fns'
import { es } from 'date-fns/locale'
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from '@heroicons/vue/24/outline'
import TaskRow from '@/components/TaskRow.vue'
import { BUSY_DAY, buildMonth, type CalendarDay } from '@/utils/calendar'
import type { TodoWithRelations } from '@/interfaces'

/**
 * Las entregas pendientes en un mes. Cada día se tiñe según cuántas tiene, y
 * las semanas con muchas se marcan: así se ven de un vistazo las semanas
 * cargadas. Al elegir un día salen sus tareas debajo.
 */

const props = defineProps<{ todos: TodoWithRelations[] }>()

const emit = defineEmits<{
  toggle: [id: string]
  edit: [todo: TodoWithRelations]
  delete: [id: string]
  /** Nueva tarea para ese día (yyyy-MM-dd) */
  create: [day: string]
}>()

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

const month = ref(startOfMonth(new Date()))
const selectedKey = ref(format(new Date(), 'yyyy-MM-dd'))

const weeks = computed(() => buildMonth(month.value, props.todos))
const days = computed(() => weeks.value.flatMap(w => w.days))
const selectedDay = computed(() => days.value.find(d => d.key === selectedKey.value) ?? null)
const showingCurrent = computed(() => isSameMonth(month.value, new Date()))

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const monthLabel = computed(() => capitalize(format(month.value, "MMMM 'de' yyyy", { locale: es })))
const selectedLabel = computed(() => {
  const day = selectedDay.value
  if (!day) return ''
  const n = day.items.length
  const date = capitalize(format(day.date, "EEEE d 'de' MMMM", { locale: es }))
  return n ? `${date} · ${n} ${n === 1 ? 'entrega' : 'entregas'}` : date
})

function dayLabel(day: CalendarDay<TodoWithRelations>) {
  const date = format(day.date, "EEEE d 'de' MMMM", { locale: es })
  const n = day.items.length
  const count = n ? `${n} ${n === 1 ? 'entrega' : 'entregas'}` : 'sin entregas'
  return `${date}${day.isToday ? ', hoy' : ''}: ${count}`
}

function shift(delta: number) {
  month.value = addMonths(month.value, delta)
  // Se elige el primer día con entregas del mes nuevo (o el 1)
  const first = days.value.find(d => d.inMonth && d.items.length) ?? days.value.find(d => d.inMonth)
  if (first) selectedKey.value = first.key
}

function goToday() {
  month.value = startOfMonth(new Date())
  selectedKey.value = format(new Date(), 'yyyy-MM-dd')
}
</script>

<style scoped>
.cal {
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  padding: 1rem;
}

.cal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.75rem;
}

.cal-nav {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.cal-title {
  min-width: 11rem;
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  text-align: center;
}

.icon-btn,
.today-btn,
.add-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--color-gray-300);
  background: var(--color-surface);
  color: var(--color-gray-800);
  border-radius: 8px;
  font: inherit;
  cursor: pointer;
}

.icon-btn {
  width: 2.25rem;
  height: 2.25rem;
}

.icon-btn svg {
  width: 1.125rem;
  height: 1.125rem;
}

.today-btn,
.add-btn {
  gap: 0.375rem;
  min-height: 2.25rem;
  padding: 0 0.875rem;
  font-size: 0.875rem;
  font-weight: 600;
}

.icon-btn:hover,
.today-btn:hover,
.add-btn:hover {
  border-color: var(--color-primary-tint);
  background: var(--color-primary-wash);
  color: var(--color-primary-ink);
}

.add-icon {
  width: 1rem;
  height: 1rem;
}

.weekdays,
.week-days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.25rem;
}

.weekday {
  padding: 0.25rem 0;
  font-size: 0.75rem;
  font-weight: 600;
  text-align: center;
  color: var(--color-gray-500);
}

.weekday abbr {
  text-decoration: none;
}

.week {
  margin-top: 0.25rem;
  border-radius: 10px;
}

.week.is-busy {
  padding: 0.25rem;
  background: var(--color-amber-wash);
}

.week-flag {
  margin: 0 0 0.25rem 0.25rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--color-amber-ink);
}

.day {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.25rem;
  min-height: 5.25rem;
  padding: 0.375rem;
  border: 1px solid var(--color-line);
  border-radius: 8px;
  background: var(--color-surface);
  color: var(--color-gray-900);
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}

.day:hover {
  border-color: var(--color-primary-tint);
}

.day:focus-visible {
  outline: 2px solid var(--color-primary-strong);
  outline-offset: 1px;
}

.day.is-out {
  opacity: 0.45;
}

.day.is-past:not(.is-today) .day-num {
  color: var(--color-gray-500);
}

.day.load-medium,
.legend-swatch.load-medium {
  background: var(--color-sandy-tint);
  border-color: transparent;
}

.day.load-busy,
.legend-swatch.load-busy {
  background: var(--color-primary-tint);
  border-color: transparent;
}

.day.is-selected {
  border-color: var(--color-primary-strong);
  box-shadow: inset 0 0 0 1px var(--color-primary-strong);
}

.day-num {
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1;
}

.day.is-today .day-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: flex-start;
  min-width: 1.5rem;
  height: 1.5rem;
  margin: -0.125rem;
  padding: 0 0.25rem;
  border-radius: 999px;
  background: var(--color-primary-strong);
  color: #fff;
}

.day-items {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
}

.chip {
  display: block;
  padding: 0.0625rem 0.3125rem;
  border-left: 3px solid var(--cat);
  border-radius: 3px;
  background: color-mix(in srgb, var(--color-surface) 75%, transparent);
  font-size: 0.6875rem;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chip-more {
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--color-gray-600);
}

.day-dots {
  display: none;
  gap: 0.1875rem;
  margin-top: auto;
}

.dot {
  width: 0.4375rem;
  height: 0.4375rem;
  border-radius: 50%;
}

.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  margin: 0.75rem 0 0;
  font-size: 0.75rem;
  color: var(--color-gray-600);
}

.legend-swatch {
  display: inline-block;
  width: 0.875rem;
  height: 0.875rem;
  margin-left: 0.5rem;
  border-radius: 3px;
}

.legend-swatch:first-child {
  margin-left: 0;
}

.agenda {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--color-line);
}

.agenda-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.5rem;
}

.agenda-head h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.agenda-rows {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  overflow: hidden;
}

.agenda-empty {
  margin: 0;
  padding: 0.75rem 0;
  font-size: 0.9375rem;
  color: var(--color-gray-600);
}

/* Teléfono: en vez de títulos, puntos del color de la materia */
@media (max-width: 640px) {
  .cal {
    padding: 0.75rem;
  }

  .day {
    min-height: 3.25rem;
    padding: 0.3125rem;
    align-items: center;
    text-align: center;
  }

  .day.is-today .day-num {
    align-self: center;
  }

  .day-items {
    display: none;
  }

  .day-dots {
    display: flex;
  }

  .cal-title {
    min-width: 9rem;
    font-size: 1rem;
  }
}
</style>
