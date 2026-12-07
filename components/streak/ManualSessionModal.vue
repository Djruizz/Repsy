<template>
  <BaseModal :open="open" title="Registrar entreno" @close="$emit('close')">
    <div class="space-y-4">
      <p class="text-sm text-slate-300">
        Selecciona la rutina que hiciste el
        <span class="font-semibold text-white">{{ weekday.toLowerCase() }} {{ dateLabel }}</span>.
      </p>

      <div v-if="days.length" class="space-y-2">
        <p class="label">Días de la semana</p>
        <div class="space-y-1.5">
          <button
            v-for="d in days"
            :key="d.id"
            type="button"
            class="flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition"
            :class="
              selectedId === d.id
                ? 'border-lime/50 bg-lime/10 text-white'
                : 'border-white/5 bg-white/[0.02] text-slate-300 hover:border-white/10 hover:bg-white/5'
            "
            @click="selectedId = d.id"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold">{{ d.dayName }}</span>
                <span
                  v-if="d.dayName === weekday"
                  class="rounded-full bg-lime/15 px-2 py-0.5 text-[10px] font-semibold text-lime"
                >
                  Corresponde al día
                </span>
              </div>
              <p class="truncate text-xs text-slate-400">
                {{ d.routineName || `${d.items.length} elementos` }}
              </p>
            </div>
            <span
              class="grid h-5 w-5 shrink-0 place-items-center rounded-full border transition"
              :class="selectedId === d.id ? 'border-lime bg-lime text-ink-950' : 'border-white/15'"
            >
              <AppIcon v-if="selectedId === d.id" name="check" class="h-3 w-3" :stroke-width="3" />
            </span>
          </button>
        </div>
      </div>

      <p v-if="!days.length && !routines.length" class="rounded-xl border border-white/5 bg-white/[0.02] px-4 py-3 text-sm text-slate-400">
        No tienes rutinas activas con ejercicios configuradas.
      </p>

      <div v-if="routines.length" class="space-y-2">
        <p class="label">Rutinas libres</p>
        <div class="space-y-1.5">
          <button
            v-for="r in routines"
            :key="r.id"
            type="button"
            class="flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition"
            :class="
              selectedId === r.id
                ? 'border-lime/50 bg-lime/10 text-white'
                : 'border-white/5 bg-white/[0.02] text-slate-300 hover:border-white/10 hover:bg-white/5'
            "
            @click="selectedId = r.id"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">{{ r.routineName || 'Rutina libre' }}</p>
              <p class="text-xs text-slate-400">
                {{ r.items.length ? `${r.items.length} elementos` : 'Sin ejercicios' }}
              </p>
            </div>
            <span
              class="grid h-5 w-5 shrink-0 place-items-center rounded-full border transition"
              :class="selectedId === r.id ? 'border-lime bg-lime text-ink-950' : 'border-white/15'"
            >
              <AppIcon v-if="selectedId === r.id" name="check" class="h-3 w-3" :stroke-width="3" />
            </span>
          </button>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex gap-2.5">
        <button type="button" class="btn-ghost flex-1" @click="$emit('close')">Cancelar</button>
        <button
          type="button"
          class="btn-primary flex-1"
          :disabled="!selectedId"
          @click="selectedId && $emit('confirm', selectedId)"
        >
          <AppIcon name="check" class="h-4 w-4" :stroke-width="2.5" />
          Guardar entreno
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import type { Day } from '~/types'

const props = defineProps<{
  open: boolean
  dateLabel: string
  weekday: string
  days: Day[]
  routines: Day[]
  defaultDayId: string
}>()

defineEmits<{
  close: []
  confirm: [dayId: string]
}>()

const selectedId = ref(props.defaultDayId)

watch(
  () => [props.open, props.defaultDayId] as const,
  ([isOpen, def]) => {
    if (isOpen) selectedId.value = def
  },
)
</script>
