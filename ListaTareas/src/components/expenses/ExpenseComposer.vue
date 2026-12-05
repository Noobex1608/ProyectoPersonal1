<template>
  <form ref="formEl" class="panel composer" novalidate @submit.prevent="submit">
    <div class="panel-head">
      <h2 class="panel-title">{{ editing ? 'Editar gasto' : 'Apuntar gasto' }}</h2>
      <button v-if="editing" type="button" class="icon-btn" aria-label="Cancelar la edición" @click="cancel">
        <XMarkIcon class="icon-btn-glyph" aria-hidden="true" />
      </button>
    </div>

    <div class="field">
      <label for="expense-amount" class="field-label">Importe</label>
      <div class="money-input" :class="{ 'has-error': amountError }">
        <span class="money-symbol" aria-hidden="true">$</span>
        <input
          id="expense-amount"
          ref="amountInput"
          v-model="form.amount"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          placeholder="0.00"
          :aria-invalid="!!amountError"
          aria-describedby="expense-amount-error"
          @input="amountError = ''"
        />
      </div>
      <p v-if="amountError" id="expense-amount-error" class="field-error">{{ amountError }}</p>
    </div>

    <div class="field">
      <label for="expense-description" class="field-label">En qué</label>
      <input
        id="expense-description"
        v-model="form.description"
        type="text"
        class="text-input"
        maxlength="80"
        placeholder="Almuerzo, taxi, copias…"
      />
    </div>

    <fieldset class="field">
      <legend class="field-label">Categoría</legend>
      <div class="category-options">
        <label v-for="category in EXPENSE_CATEGORIES" :key="category" class="category-option">
          <input v-model="form.category" type="radio" name="expense-category" :value="category" class="visually-hidden" />
          <component :is="meta[category].icon" class="option-glyph" aria-hidden="true" />
          {{ meta[category].name }}
        </label>
      </div>
    </fieldset>

    <div class="field">
      <label for="expense-date" class="field-label">Fecha</label>
      <input id="expense-date" v-model="form.day" type="date" class="text-input" :max="todayKey" required />
    </div>

    <div class="composer-actions">
      <template v-if="editing">
        <button
          v-if="confirmingId === editing.id"
          type="button"
          class="btn-danger"
          @click="emit('delete', editing)"
        >
          ¿Eliminar?
        </button>
        <button
          v-else
          type="button"
          class="icon-btn icon-btn--danger composer-delete"
          aria-label="Eliminar este gasto"
          @click="confirmingId = editing.id"
        >
          <TrashIcon class="icon-btn-glyph" aria-hidden="true" />
        </button>
        <button type="button" class="btn-ghost" @click="cancel">Cancelar</button>
      </template>
      <button type="submit" class="btn-primary" :disabled="saving">
        {{ saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Apuntar' }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { OFFLINE_QUEUED_MESSAGE } from '@/utils/networkError'
import { format } from 'date-fns'
import { TrashIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { useExpensesStore } from '@/stores/expenses'
import { useToast } from '@/composables/useToast'
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_META as meta,
  formatMoney,
  parseAmount,
  type Expense,
  type ExpenseCategory
} from '@/utils/expenses'

/**
 * Formulario para apuntar un gasto o editar `editing`. Al guardar o cancelar
 * emite `close`; la vista decide qué deja de editarse.
 */
const props = defineProps<{ editing: Expense | null }>()

/** Gasto cuya eliminación espera confirmación (compartido con la lista) */
const confirmingId = defineModel<string | null>('confirmingId', { required: true })

const emit = defineEmits<{
  close: []
  delete: [expense: Expense]
}>()

const store = useExpensesStore()
const { success, info, error: showError } = useToast()

interface ExpenseForm {
  amount: string
  description: string
  category: ExpenseCategory
  day: string
}

const form = ref<ExpenseForm>(blankForm())
const saving = ref(false)
const amountError = ref('')
const formEl = ref<HTMLFormElement | null>(null)
const amountInput = ref<HTMLInputElement | null>(null)

const todayKey = computed(() => format(new Date(), 'yyyy-MM-dd'))

function blankForm(category: ExpenseCategory = 'comida'): ExpenseForm {
  return { amount: '', description: '', category, day: format(new Date(), 'yyyy-MM-dd') }
}

watch(() => props.editing, expense => {
  if (!expense) return
  form.value = {
    amount: expense.amount.toFixed(2),
    description: expense.description ?? '',
    category: expense.category,
    day: format(new Date(expense.spent_at), 'yyyy-MM-dd')
  }
  amountError.value = ''
})

/** Vacía el formulario; `keepCategory` conserva la categoría elegida para el siguiente gasto. */
function reset(keepCategory = false) {
  form.value = blankForm(keepCategory ? form.value.category : 'comida')
  amountError.value = ''
}

function cancel() {
  reset()
  emit('close')
}

/** Lleva el formulario a la vista y pone el foco en el importe. */
function focus() {
  formEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  amountInput.value?.focus({ preventScroll: true })
}

defineExpose({ focus, reset })

// Hoy guarda la hora real; otro día, el mediodía de ese día. Al editar sin cambiar el día se conserva la hora.
function spentAtFor(day: string): string {
  const editing = props.editing
  if (editing && format(new Date(editing.spent_at), 'yyyy-MM-dd') === day) return editing.spent_at
  if (day === todayKey.value) return new Date().toISOString()
  return new Date(`${day}T12:00:00`).toISOString()
}

async function submit() {
  const amount = parseAmount(form.value.amount)
  if (amount === null) {
    amountError.value = 'Escribe un importe mayor que 0, por ejemplo 4.50'
    amountInput.value?.focus()
    return
  }
  const day = form.value.day && form.value.day <= todayKey.value ? form.value.day : todayKey.value
  const input = {
    amount,
    category: form.value.category,
    description: form.value.description.trim() || null,
    spent_at: spentAtFor(day)
  }

  const wasEditing = !!props.editing
  saving.value = true
  const result = props.editing
    ? await store.updateExpense(props.editing.id, input)
    : await store.createExpense(input)
  saving.value = false

  if (result.error) {
    showError('No se pudo guardar el gasto. Inténtalo de nuevo.')
    return
  }
  if (result.queued) info(OFFLINE_QUEUED_MESSAGE)
  else success(wasEditing ? 'Gasto actualizado' : `Apuntado: ${formatMoney(amount)}`)
  reset(true)
  emit('close')
}
</script>

<style scoped src="./expenses-ui.css"></style>
