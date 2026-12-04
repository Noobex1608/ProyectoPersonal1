<template>
  <component :is="icon.component" v-if="icon" class="category-icon" aria-hidden="true" />
  <span v-else-if="emoji" class="category-emoji" aria-hidden="true">{{ emoji }}</span>
  <span v-else class="category-initial" aria-hidden="true">{{ initial }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { findCategoryIcon, legacyEmoji } from '../utils/categoryIcons'

const props = defineProps<{ icon: string | null | undefined; name?: string }>()

const icon = computed(() => findCategoryIcon(props.icon))
const emoji = computed(() => legacyEmoji(props.icon))
const initial = computed(() => (props.name ?? '').trim().charAt(0).toUpperCase() || 'A')
</script>

<style scoped>
.category-icon {
  width: 55%;
  height: 55%;
  stroke-width: 1.75;
}

.category-emoji {
  font-size: 1.1em;
  line-height: 1;
}

.category-initial {
  font-weight: 700;
  line-height: 1;
}
</style>
