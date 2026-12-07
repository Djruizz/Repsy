<template>
  <BaseModal
    :open="!!current && !inRunner"
    title="Entreno pendiente de finalizar"
    @close="onSnooze"
  >
    <div v-if="current" class="space-y-4">
      <p class="text-sm text-slate-300">
        Dejaste una sesión sin finalizar. ¿Completaste este entrenamiento y quieres sumarlo a tu racha?
      </p>

      <div class="surface-raised space-y-3 p-4">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-lime/15 text-lime">
              <AppIcon name="dumbbell" class="h-4 w-4" />
            </span>
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold text-white">{{ current.dayLabel }}</p>
              <p class="text-xs capitalize text-slate-400">{{ formatDate(current.dateKey) }}</p>
            </div>
          </div>
          <span v-if="current.durationMs > 0" class="chip shrink-0 bg-white/5 text-slate-300">
            <AppIcon name="timer" class="h-3.5 w-3.5" />
            <span class="font-mono">{{ formatDuration(Math.round(current.durationMs / 1000)) }}</span>
          </span>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-xs text-slate-400">
            <span>Progreso registrado</span>
            <span class="font-mono font-semibold text-lime">
              {{ current.doneSets }}/{{ current.totalSets }} series ({{ current.percent }}%)
            </span>
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-white/5">
            <div
              class="h-full rounded-full bg-lime transition-all"
              :style="{ width: `${current.percent}%` }"
            />
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex gap-2.5">
        <button class="btn-danger flex-1" @click="onDiscard">
          <AppIcon name="trash" class="h-4 w-4" />
          Descartar
        </button>
        <button class="btn-primary flex-1" @click="onRescue">
          <AppIcon name="check" class="h-4 w-4" :stroke-width="2.5" />
          Completar y sumar
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { parseDateKey } from '~/composables/useCalendar'
import { formatDuration } from '~/composables/useTimer'

const route = useRoute()
const { pendingStaleSessions, rescueSession, deleteSession, resolveStaleNow } = useGymData()

const snoozedIds = ref<Set<string>>(new Set())
const inRunner = computed(() => route.path.startsWith('/correr/'))

const current = computed(() =>
  pendingStaleSessions.value.find((entry) => !snoozedIds.value.has(entry.session.id)) ?? null,
)

function formatDate(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

function onRescue() {
  if (!current.value) return
  rescueSession(current.value.session.id)
}

function onDiscard() {
  if (!current.value) return
  deleteSession(current.value.session.id)
}

function onSnooze() {
  if (!current.value) return
  snoozedIds.value = new Set(snoozedIds.value).add(current.value.session.id)
}

function onVisibilityChange() {
  if (typeof document === 'undefined' || document.visibilityState !== 'visible') return
  if (!inRunner.value) resolveStaleNow()
}

onMounted(() => {
  if (!inRunner.value) resolveStaleNow()
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }
})

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
})
</script>
