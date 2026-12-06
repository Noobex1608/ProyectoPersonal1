<template>
  <form class="panel" novalidate @submit.prevent="save">
    <h2 class="panel-title">Presupuesto semanal</h2>
    <p class="panel-text">
      De lunes a domingo. El bot de Telegram te avisa al llegar al 80 % y el domingo por la noche te manda el resumen de la semana.
    </p>
    <div class="field">
      <label for="weekly-budget" class="visually-hidden">Presupuesto semanal</label>
      <div class="budget-row">
        <div class="money-input" :class="{ 'has-error': budgetError }">
          <span class="money-symbol" aria-hidden="true">$</span>
          <input
            id="weekly-budget"
            v-model="budgetInput"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            placeholder="Sin presupuesto"
            :aria-invalid="!!budgetError"
            @input="budgetError = ''"
          />
        </div>
        <button type="submit" class="btn-secondary" :disabled="saving || !changed">Guardar</button>
      </div>
      <p v-if="budgetError" class="field-error">{{ budgetError }}</p>
    </div>
    <button v-if="budget !== null" type="button" class="link-btn" :disabled="saving" @click="remove">
      Quitar presupuesto
    </button>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { OFFLINE_QUEUED_MESSAGE } from '@/utils/networkError'
import { useExpensesStore } from '@/stores/expenses'
import { useToast } from '@/composables/useToast'
import { formatMoney, parseAmount } from '@/utils/expenses'

/** Fija o quita el presupuesto semanal (lo usa también el bot de Telegram). */
const store = useExpensesStore()
const { success, info, error: showError } = useToast()

const budget = computed(() => store.weeklyBudget)
const budgetInput = ref('')
const budgetError = ref('')
const saving = ref(false)

watch(budget, value => {
  budgetInput.value = value === null ? '' : value.toFixed(2)
}, { immediate: true })

const changed = computed(() => {
  const parsed = budgetInput.value.trim() ? parseAmount(budgetInput.value) : null
  return budgetInput.value.trim() !== '' && parsed !== budget.value
})

async function save() {
  const amount = parseAmount(budgetInput.value)
  if (amount === null) {
    budgetError.value = 'Escribe un importe mayor que 0'
    return
  }
  saving.value = true
  const { error, queued } = await store.setWeeklyBudget(amount)
  saving.value = false
  if (error) {
    showError('No se pudo guardar el presupuesto.')
    return
  }
  if (queued) info(OFFLINE_QUEUED_MESSAGE)
  else success(`Presupuesto semanal: ${formatMoney(amount)}`)
}

async function remove() {
  saving.value = true
  const { error, queued } = await store.setWeeklyBudget(null)
  saving.value = false
  if (error) {
    showError('No se pudo quitar el presupuesto.')
    return
  }
  if (queued) info(OFFLINE_QUEUED_MESSAGE)
  else success('Presupuesto quitado')
}
</script>

<style scoped src="./expenses-ui.css"></style>
