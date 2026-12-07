import { ref, watch, computed } from 'vue'
import type {
  Day,
  RoutineItem,
  Exercise,
  Rest,
  GymData,
  RunSession,
  MuscleGroup,
  CustomExercise,
  ExerciseOption,
  ScheduleSnapshot,
} from '~/types'
import { localDayKey, todayKey, parseDateKey } from '~/composables/useCalendar'
import {
  useExerciseCatalog,
  CUSTOM_ID_PREFIX,
  toCatalogExerciseId,
  isCatalogExerciseId,
  isCustomExerciseId,
  normalizeExerciseName,
} from '~/composables/useExerciseCatalog'

const STORAGE_KEY = 'gymapp:data'
const DATA_VERSION = 1

function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function emptyDay(dayName: string): Day {
  return {
    id: uid(),
    dayName,
    routineName: '',
    description: '',
    warmup: '',
    items: [],
    enabled: true
  }
}

function defaultData(): GymData {
  return {
    version: DATA_VERSION,
    days: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map(emptyDay),
    routines: [],
    sessions: [],
    customExercises: [],
    scheduleHistory: []
  }
}

const REQUIRED_DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

function sessionItemDone(s: RunSession, item: RoutineItem): boolean {
  if (s.itemStates?.[item.id] === 'done') return true
  if (item.type === 'rest') return false
  const setStates = s.setStates ?? {}
  for (let i = 0; i < item.sets; i++) {
    const st = setStates[`${item.id}:${i}`]
    if (st !== 'done' && st !== 'skipped') return false
  }
  return true
}

function sessionComplete(s: RunSession, entries: Day[]): boolean {
  const day = entries.find((d) => d.id === s.dayId)
  if (!day || !day.items.length) return false
  return day.items.every((item) => sessionItemDone(s, item))
}

const AUTO_RESCUE_THRESHOLD = 0.8

export interface SessionProgress {
  doneSets: number
  totalSets: number
  ratio: number
}

export interface PendingStaleSession {
  session: RunSession
  dayLabel: string
  dayName: string
  dateKey: string
  doneSets: number
  totalSets: number
  percent: number
  durationMs: number
}

function calcSessionProgress(s: RunSession, entries: Day[]): SessionProgress {
  const day = entries.find((d) => d.id === s.dayId)
  if (!day || !day.items.length) return { doneSets: 0, totalSets: 0, ratio: 0 }

  let totalSets = 0
  let doneSets = 0
  const setStates = s.setStates ?? {}
  const itemStates = s.itemStates ?? {}

  for (const item of day.items) {
    if (item.type !== 'exercise') continue
    totalSets += item.sets
    const itemDone = itemStates[item.id] === 'done'
    for (let i = 0; i < item.sets; i++) {
      const st = setStates[`${item.id}:${i}`]
      if (st === 'done' || (st === undefined && itemDone)) doneSets++
    }
  }

  // Rutina compuesta solo por descansos
  if (totalSets === 0) {
    const rests = day.items.filter((i) => i.type === 'rest')
    totalSets = rests.length
    doneSets = rests.filter((i) => itemStates[i.id] === 'done').length
  }

  return {
    doneSets,
    totalSets,
    ratio: totalSets > 0 ? doneSets / totalSets : 0,
  }
}

function rescueSessionData(s: RunSession): RunSession {
  const startedAt = s.startedAt ?? s.date
  const durationMs = s.lastActiveAt
    ? Math.max(0, new Date(s.lastActiveAt).getTime() - new Date(startedAt).getTime())
    : s.durationMs
  // Cuenta para el día en que se entrenó, no para hoy
  return { ...s, completed: true, date: startedAt, durationMs, activeTimer: null }
}

// Sesiones incompletas que no empezaron hoy:
// - 100% o >= 80% de series completadas: se rescatan automáticamente (cuentan para su día real).
// - 1% - 79% (doneSets > 0): se conservan pendientes para pedir confirmación al usuario.
// - 0% (sin progreso real): se descartan en silencio.
function resolveStaleSessions(
  sessions: RunSession[],
  entries: Day[],
): { sessions: RunSession[]; changed: boolean } {
  const today = todayKey()
  const out: RunSession[] = []
  let changed = false
  for (const s of sessions) {
    if (s.completed || localDayKey(s.startedAt ?? s.date) === today) {
      out.push(s)
      continue
    }
    if (sessionComplete(s, entries)) {
      changed = true
      out.push(rescueSessionData(s))
      continue
    }
    const { doneSets, ratio } = calcSessionProgress(s, entries)
    if (doneSets === 0) {
      changed = true
      continue
    }
    if (ratio >= AUTO_RESCUE_THRESHOLD) {
      changed = true
      out.push(rescueSessionData(s))
      continue
    }
    if (s.activeTimer) {
      changed = true
      out.push({ ...s, activeTimer: null })
    } else {
      out.push(s)
    }
  }
  return { sessions: out, changed }
}

function normalizeSession(s: Partial<RunSession>): RunSession {
  return {
    ...s,
    startedAt: s.startedAt ?? s.date,
    durationMs: s.durationMs ?? 0,
    setWeights: s.setWeights ?? {},
    exerciseIds: s.exerciseIds ? { ...s.exerciseIds } : {},
    restCycle: s.restCycle ?? {},
    restElapsed: s.restElapsed ?? {},
    activeTimer: s.activeTimer ?? null,
  } as RunSession
}

function normalizeCustomExercises(raw: unknown): CustomExercise[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: CustomExercise[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const candidate = item as Partial<CustomExercise>
    const id = typeof candidate.id === 'string' && candidate.id ? candidate.id : ''
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      name,
      muscle_group: candidate.muscle_group ?? 'full_body',
    })
  }
  return out
}

function extractItemIdFromSetKey(key: string): string | null {
  const sep = key.lastIndexOf(':')
  if (sep <= 0) return null
  return key.slice(0, sep)
}

/**
 * Migración idempotente: asigna `exerciseId` estable (`cat:<id>` o `custom:<uid>`)
 * a todos los ejercicios y sella `session.exerciseIds` desde las rutinas actuales.
 * Devuelve `true` si modificó los datos.
 */
function migrateExerciseIdentities(d: GymData): boolean {
  const catalog = useExerciseCatalog()
  let changed = false

  if (!Array.isArray(d.customExercises)) {
    d.customExercises = []
    changed = true
  }

  const customById = new Map<string, CustomExercise>()
  const customByNormName = new Map<string, CustomExercise>()
  for (const ex of d.customExercises) {
    customById.set(ex.id, ex)
    const norm = normalizeExerciseName(ex.name)
    if (norm && !customByNormName.has(norm)) customByNormName.set(norm, ex)
  }

  function resolveOrCreate(name: string, muscleGroup: MuscleGroup): string {
    const trimmed = name.trim()
    const catMatch = catalog.findByExactName(trimmed) ?? catalog.findByNormalizedName(trimmed)
    if (catMatch) return toCatalogExerciseId(catMatch.id)

    const norm = normalizeExerciseName(trimmed)
    if (norm) {
      const existing = customByNormName.get(norm)
      if (existing) return existing.id
    }

    const created: CustomExercise = {
      id: `${CUSTOM_ID_PREFIX}${uid()}`,
      name: trimmed || 'Ejercicio',
      muscle_group: muscleGroup,
    }
    d.customExercises!.push(created)
    customById.set(created.id, created)
    if (norm) customByNormName.set(norm, created)
    changed = true
    return created.id
  }

  const allEntries = [...d.days, ...d.routines]
  const dayItemExerciseId = new Map<string, Map<string, string>>()

  for (const entry of allEntries) {
    const itemMap = new Map<string, string>()
    dayItemExerciseId.set(entry.id, itemMap)
    for (const item of entry.items) {
      if (item.type !== 'exercise') continue
      if (!item.exerciseId) {
        item.exerciseId = resolveOrCreate(item.name, item.muscle_group)
        changed = true
      } else if (isCustomExerciseId(item.exerciseId) && !customById.has(item.exerciseId)) {
        const recovered: CustomExercise = {
          id: item.exerciseId,
          name: item.name.trim() || 'Ejercicio',
          muscle_group: item.muscle_group,
        }
        d.customExercises!.push(recovered)
        customById.set(recovered.id, recovered)
        const norm = normalizeExerciseName(recovered.name)
        if (norm && !customByNormName.has(norm)) customByNormName.set(norm, recovered)
        changed = true
      }
      itemMap.set(item.id, item.exerciseId)
    }
  }

  for (const s of d.sessions) {
    if (!s.exerciseIds) {
      s.exerciseIds = {}
      changed = true
    }
    const itemMap = dayItemExerciseId.get(s.dayId)
    if (!itemMap) continue

    const referencedItemIds = new Set<string>()
    for (const k of Object.keys(s.setWeights ?? {})) {
      const itemId = extractItemIdFromSetKey(k)
      if (itemId) referencedItemIds.add(itemId)
    }
    for (const itemId of Object.keys(s.itemStates ?? {})) {
      referencedItemIds.add(itemId)
    }
    for (const itemId of referencedItemIds) {
      if (s.exerciseIds[itemId]) continue
      const exId = itemMap.get(itemId)
      if (exId) {
        s.exerciseIds[itemId] = exId
        changed = true
      }
    }
  }

  return changed
}

function normalizeDay(d: Partial<Day>): Day {
  return {
    ...emptyDay(''),
    ...d,
    items: Array.isArray(d.items)
      ? d.items.map((it) =>
          it.type === 'exercise'
            ? { ...(it as Exercise), score_by: (it as Exercise).score_by ?? 'reps' as const }
            : it,
        )
      : [],
  }
}

/** Rutina libre: día sin weekday (dayName: ''), corrible en cualquier momento. */
function normalizeRoutine(d: Partial<Day>): Day {
  return { ...normalizeDay(d), dayName: '' }
}

const INITIAL_SCHEDULE_DATE = '1970-01-01'
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

function computeActiveDayNames(days: Day[]): string[] {
  const active = new Set(
    days.filter((d) => d.enabled && d.items.length > 0).map((d) => d.dayName),
  )
  return REQUIRED_DAYS.filter((name) => active.has(name))
}

function sameActiveDays(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((name, idx) => name === b[idx])
}

function canonicalizeActiveDays(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const valid = new Set(
    raw.filter((x): x is string => typeof x === 'string' && REQUIRED_DAYS.includes(x)),
  )
  return REQUIRED_DAYS.filter((name) => valid.has(name))
}

function normalizeScheduleHistory(raw: unknown): ScheduleSnapshot[] {
  if (!Array.isArray(raw)) return []
  const byDate = new Map<string, string[]>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const candidate = entry as Partial<ScheduleSnapshot>
    if (
      typeof candidate.effectiveFrom !== 'string' ||
      !DATE_KEY_RE.test(candidate.effectiveFrom)
    ) {
      continue
    }
    byDate.set(candidate.effectiveFrom, canonicalizeActiveDays(candidate.activeDays))
  }
  const sortedDates = [...byDate.keys()].sort()
  const compact: ScheduleSnapshot[] = []
  for (const effectiveFrom of sortedDates) {
    const activeDays = byDate.get(effectiveFrom)!
    const prev = compact[compact.length - 1]
    if (prev && sameActiveDays(prev.activeDays, activeDays)) continue
    compact.push({ effectiveFrom, activeDays })
  }
  return compact
}

/**
 * Inicializa `scheduleHistory` en datos migrados que aún no lo tienen,
 * preservando el horario actual desde el inicio del historial.
 */
function ensureInitialScheduleHistory(d: GymData): boolean {
  if (!Array.isArray(d.scheduleHistory)) d.scheduleHistory = []
  if (d.scheduleHistory.length > 0) return false
  const current = computeActiveDayNames(d.days)
  if (current.length === 0) return false
  d.scheduleHistory.push({ effectiveFrom: INITIAL_SCHEDULE_DATE, activeDays: current })
  return true
}

/**
 * Mantiene `scheduleHistory` sincronizado con los días activos actuales.
 * Varios cambios en la misma fecha local se fusionan en el snapshot de ese día.
 */
function syncScheduleHistory(d: GymData, effectiveDate = todayKey()): boolean {
  if (!Array.isArray(d.scheduleHistory)) d.scheduleHistory = []
  const history = d.scheduleHistory
  const current = computeActiveDayNames(d.days)

  if (history.length === 0) {
    if (current.length === 0) return false
    history.push({ effectiveFrom: effectiveDate, activeDays: current })
    return true
  }

  const last = history[history.length - 1]
  if (sameActiveDays(last.activeDays, current)) return false

  if (last.effectiveFrom === effectiveDate) {
    if (history.length >= 2 && sameActiveDays(history[history.length - 2].activeDays, current)) {
      history.pop()
    } else {
      last.activeDays = current
    }
    return true
  }

  if (effectiveDate > last.effectiveFrom) {
    history.push({ effectiveFrom: effectiveDate, activeDays: current })
    return true
  }

  history.push({ effectiveFrom: effectiveDate, activeDays: current })
  d.scheduleHistory = normalizeScheduleHistory(history)
  return true
}

function readFromStorage(): GymData {
  if (typeof localStorage === 'undefined') return defaultData()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GymData>
      const storedDays = Array.isArray(parsed.days) && parsed.days.length
        ? parsed.days.map((d) => ({
            ...emptyDay(''),
            ...d,
            items: Array.isArray(d.items)
              ? d.items.map((it) =>
                  it.type === 'exercise'
                    ? { ...(it as Exercise), score_by: (it as Exercise).score_by ?? 'reps' as const }
                    : it,
                )
              : [],
          }))
        : []
      const byName = new Map(storedDays.map((d) => [d.dayName, d]))
      const days = REQUIRED_DAYS.map((name) => byName.get(name) ?? emptyDay(name))
      const routines = Array.isArray(parsed.routines)
        ? parsed.routines.map(normalizeRoutine)
        : []
      const storedSessions = Array.isArray(parsed.sessions)
        ? parsed.sessions.map(normalizeSession)
        : []
      const resolved = resolveStaleSessions(storedSessions, [...days, ...routines])
      const result: GymData = {
        version: DATA_VERSION,
        days,
        routines,
        sessions: resolved.sessions,
        customExercises: normalizeCustomExercises(parsed.customExercises),
        scheduleHistory: normalizeScheduleHistory(parsed.scheduleHistory),
      }
      const migrated = migrateExerciseIdentities(result)
      const scheduleMigrated = ensureInitialScheduleHistory(result)
      if (resolved.changed || migrated || scheduleMigrated) {
        // Se rescataron/descartaron sesiones caducas, se migraron exerciseIds o scheduleHistory: persistir de inmediato
        writeToStorage(result)
      }
      return result
    }
  } catch {
    // fall through to default
  }
  const fresh = defaultData()
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh))
  }
  return fresh
}

function writeToStorage(d: GymData) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d))
  }
}

// ── Shared singleton state (SPA mode: localStorage always available) ──────
const data = ref<GymData>(readFromStorage())
let watchInitialized = false
let touchGuard = false
let applyingRemote = false

export function useGymData() {
  if (!watchInitialized) {
    watchInitialized = true
    watch(
      data,
      (d) => {
        // Guard reentrante: el sellado de `updatedAt` dispararía este
        // watcher de nuevo (flush sync) y duplicaría la escritura.
        if (touchGuard) return
        if (applyingRemote) {
          applyingRemote = false
        } else {
          touchGuard = true
          syncScheduleHistory(d, todayKey())
          d.updatedAt = new Date().toISOString()
          touchGuard = false
        }
        writeToStorage(d)
      },
      { deep: true, flush: 'sync' }
    )
  }

  const days = computed(() => data.value.days)
  const routines = computed(() => data.value.routines)
  const sessions = computed(() => data.value.sessions)
  const customExercises = computed(() => data.value.customExercises ?? [])
  const scheduleHistory = computed(() => data.value.scheduleHistory ?? [])

  /** Busca por id en los 7 días y en las rutinas libres. */
  function getDay(id: string): Day | undefined {
    return (
      data.value.days.find((d) => d.id === id) ??
      data.value.routines.find((d) => d.id === id)
    )
  }

  function updateDay(id: string, patch: Partial<Day>) {
    const d = data.value.days.find((x) => x.id === id)
    if (d) Object.assign(d, patch)
  }

  function addItem(dayId: string, item: RoutineItem) {
    const d = getDay(dayId)
    if (!d) return
    if (!item.id) (item as any).id = uid()
    d.items.push(item)
  }

  function updateItem(dayId: string, itemId: string, patch: Partial<RoutineItem>) {
    const d = getDay(dayId)
    const it = d?.items.find((i) => i.id === itemId)
    if (it) Object.assign(it, patch)
  }

  function removeItem(dayId: string, itemId: string) {
    const d = getDay(dayId)
    if (!d) return
    d.items = d.items.filter((i) => i.id !== itemId)
  }

  function moveItem(dayId: string, itemId: string, dir: -1 | 1) {
    const d = getDay(dayId)
    if (!d) return
    const idx = d.items.findIndex((i) => i.id === itemId)
    const target = idx + dir
    if (idx < 0 || target < 0 || target >= d.items.length) return
    const [moved] = d.items.splice(idx, 1)
    d.items.splice(target, 0, moved)
  }

  function newExercise(partial: Partial<Exercise> = {}): Exercise {
    return {
      id: uid(),
      type: 'exercise',
      exerciseId: '',
      name: '',
      muscle_group: 'chest',
      rpe: 7,
      sets: 3,
      reps_range: '8-12',
      score_by: 'reps',
      time: 0,
      rest_between_sets: 90,
      ...partial
    }
  }

  /**
   * Resuelve la identidad canónica (`exerciseId`) para un ejercicio a partir de su nombre.
   * Si coincide con catálogo o un ejercicio personalizado existente (por nombre normalizado),
   * reutiliza ese ID; de lo contrario crea un nuevo `CustomExercise`.
   */
  function resolveExerciseIdentity(
    name: string,
    muscleGroup: MuscleGroup,
    preferredId?: string,
  ): { exerciseId: string; name: string; muscle_group: MuscleGroup } {
    const catalog = useExerciseCatalog()
    const trimmed = name.trim()
    const norm = normalizeExerciseName(trimmed)

    if (!Array.isArray(data.value.customExercises)) {
      data.value.customExercises = []
    }

    if (preferredId) {
      if (isCatalogExerciseId(preferredId)) {
        const cat = catalog.findById(preferredId)
        if (cat && normalizeExerciseName(cat.name) === norm) {
          return { exerciseId: toCatalogExerciseId(cat.id), name: cat.name, muscle_group: muscleGroup }
        }
      } else if (isCustomExerciseId(preferredId)) {
        const custom = data.value.customExercises.find((c) => c.id === preferredId)
        if (custom && normalizeExerciseName(custom.name) === norm) {
          return { exerciseId: custom.id, name: custom.name, muscle_group: muscleGroup }
        }
      }
    }

    const catMatch = catalog.findByExactName(trimmed) ?? catalog.findByNormalizedName(trimmed)
    if (catMatch) {
      return {
        exerciseId: toCatalogExerciseId(catMatch.id),
        name: catMatch.name,
        muscle_group: muscleGroup,
      }
    }

    const customMatch = data.value.customExercises.find(
      (c) => normalizeExerciseName(c.name) === norm,
    )
    if (customMatch) {
      return {
        exerciseId: customMatch.id,
        name: customMatch.name,
        muscle_group: muscleGroup,
      }
    }

    const created: CustomExercise = {
      id: `${CUSTOM_ID_PREFIX}${uid()}`,
      name: trimmed,
      muscle_group: muscleGroup,
    }
    data.value.customExercises.push(created)
    return {
      exerciseId: created.id,
      name: created.name,
      muscle_group: muscleGroup,
    }
  }

  /**
   * Renombra un ejercicio personalizado y propaga el cambio a todas las rutinas que lo usan,
   * manteniendo intacto su `exerciseId` y todo su historial de pesos.
   */
  function renameCustomExercise(
    exerciseId: string,
    newName: string,
    newMuscleGroup?: MuscleGroup,
  ): { ok: boolean; reason?: 'empty' | 'not-custom' | 'duplicate' } {
    if (!isCustomExerciseId(exerciseId)) return { ok: false, reason: 'not-custom' }
    const trimmed = newName.trim()
    if (!trimmed) return { ok: false, reason: 'empty' }

    const norm = normalizeExerciseName(trimmed)
    const catalog = useExerciseCatalog()
    if (catalog.findByNormalizedName(trimmed)) {
      return { ok: false, reason: 'duplicate' }
    }

    if (!Array.isArray(data.value.customExercises)) {
      data.value.customExercises = []
    }

    const duplicateCustom = data.value.customExercises.find(
      (c) => c.id !== exerciseId && normalizeExerciseName(c.name) === norm,
    )
    if (duplicateCustom) return { ok: false, reason: 'duplicate' }

    let custom = data.value.customExercises.find((c) => c.id === exerciseId)
    if (!custom) {
      custom = { id: exerciseId, name: trimmed, muscle_group: newMuscleGroup ?? 'full_body' }
      data.value.customExercises.push(custom)
    } else {
      custom.name = trimmed
      if (newMuscleGroup) custom.muscle_group = newMuscleGroup
    }

    for (const d of [...data.value.days, ...data.value.routines]) {
      for (const item of d.items) {
        if (item.type === 'exercise' && item.exerciseId === exerciseId) {
          item.name = trimmed
          if (newMuscleGroup) item.muscle_group = newMuscleGroup
        }
      }
    }
    return { ok: true }
  }

  function getExerciseMeta(exerciseId: string): ExerciseOption | null {
    if (!exerciseId) return null
    const catalog = useExerciseCatalog()
    if (isCatalogExerciseId(exerciseId)) {
      const cat = catalog.findById(exerciseId)
      if (cat) {
        return {
          id: toCatalogExerciseId(cat.id),
          name: cat.name,
          muscle_group: cat.muscleGroup,
          isCustom: false,
        }
      }
    }
    const custom = (data.value.customExercises ?? []).find((c) => c.id === exerciseId)
    if (custom) {
      return {
        id: custom.id,
        name: custom.name,
        muscle_group: custom.muscle_group,
        isCustom: true,
      }
    }
    for (const d of [...data.value.days, ...data.value.routines]) {
      for (const item of d.items) {
        if (item.type === 'exercise' && item.exerciseId === exerciseId) {
          return {
            id: item.exerciseId,
            name: item.name.trim() || 'Ejercicio',
            muscle_group: item.muscle_group,
            isCustom: isCustomExerciseId(item.exerciseId),
          }
        }
      }
    }
    return null
  }

  function newRest(partial: Partial<Rest> = {}): Rest {
    return {
      id: uid(),
      type: 'rest',
      label: 'Descanso',
      duration: 90,
      ...partial
    }
  }

  function addRoutine(): Day {
    const routine = emptyDay('')
    data.value.routines.push(routine)
    return routine
  }

  function removeRoutine(id: string) {
    data.value.routines = data.value.routines.filter((r) => r.id !== id)
    // Sus sesiones quedarían huérfanas (sin rutina no hay pesos ni nombre):
    // borrarlas también.
    data.value.sessions = data.value.sessions.filter((s) => s.dayId !== id)
  }

  function getActiveSession(dayId: string): RunSession | undefined {
    const today = todayKey()
    return data.value.sessions.find(
      (s) =>
        s.dayId === dayId &&
        !s.completed &&
        localDayKey(s.startedAt ?? s.date) === today,
    )
  }

  const pendingStaleSessions = computed<PendingStaleSession[]>(() => {
    const today = todayKey()
    const entries = [...data.value.days, ...data.value.routines]
    return data.value.sessions
      .filter((s) => !s.completed && localDayKey(s.startedAt ?? s.date) !== today)
      .map((s) => {
        const { doneSets, totalSets, ratio } = calcSessionProgress(s, entries)
        const day = getDay(s.dayId)
        const startedAt = s.startedAt ?? s.date
        const durationMs = s.lastActiveAt
          ? Math.max(0, new Date(s.lastActiveAt).getTime() - new Date(startedAt).getTime())
          : s.durationMs
        return {
          session: s,
          dayLabel: day?.routineName || day?.dayName || 'Rutina',
          dayName: day?.dayName || '',
          dateKey: localDayKey(startedAt),
          doneSets,
          totalSets,
          percent: Math.round(ratio * 100),
          durationMs,
        }
      })
      .filter((entry) => entry.doneSets > 0)
      .sort((a, b) => (b.session.startedAt ?? b.session.date).localeCompare(a.session.startedAt ?? a.session.date))
  })

  function resolveStaleNow() {
    const entries = [...data.value.days, ...data.value.routines]
    const resolved = resolveStaleSessions(data.value.sessions, entries)
    if (resolved.changed) {
      data.value.sessions = resolved.sessions
    }
  }

  function startSession(dayId: string): RunSession {
    const existing = getActiveSession(dayId)
    if (existing) return existing
    const exerciseIds: Record<string, string> = {}
    const day = getDay(dayId)
    if (day) {
      for (const item of day.items) {
        if (item.type === 'exercise' && item.exerciseId) {
          exerciseIds[item.id] = item.exerciseId
        }
      }
    }
    const session: RunSession = {
      id: uid(),
      dayId,
      date: new Date().toISOString(),
      startedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      durationMs: 0,
      completed: false,
      itemStates: {},
      setStates: {},
      setWeights: {},
      exerciseIds,
      restElapsed: {},
      restCycle: {}
    }
    data.value.sessions.push(session)
    return session
  }

  function updateSession(id: string, patch: Partial<RunSession>) {
    const s = data.value.sessions.find((x) => x.id === id)
    if (s) Object.assign(s, patch)
  }

  function completeSession(id: string) {
    const s = data.value.sessions.find((x) => x.id === id)
    if (s) {
      s.completed = true
      s.date = new Date().toISOString()
      s.activeTimer = null
    }
  }

  function isSessionComplete(s: RunSession): boolean {
    return sessionComplete(s, [...data.value.days, ...data.value.routines])
  }

  /** Marca como completada una sesión olvidada, contando para su día real. */
  function rescueSession(id: string) {
    const s = data.value.sessions.find((x) => x.id === id)
    if (s && !s.completed) Object.assign(s, rescueSessionData(s))
  }

  function deleteSession(id: string) {
    data.value.sessions = data.value.sessions.filter((s) => s.id !== id)
  }

  function addManualSession(dayId: string, dateKeyStr: string): RunSession | null {
    if (dateKeyStr > todayKey()) return null
    const day = getDay(dayId)
    if (!day) return null
    const alreadyCompleted = data.value.sessions.some(
      (s) => s.completed && localDayKey(s.date) === dateKeyStr,
    )
    if (alreadyCompleted) return null

    const localNoon = parseDateKey(dateKeyStr)
    localNoon.setHours(12, 0, 0, 0)
    const iso = localNoon.toISOString()

    const session: RunSession = {
      id: uid(),
      dayId,
      date: iso,
      startedAt: iso,
      durationMs: 0,
      completed: true,
      manual: true,
      itemStates: {},
      setStates: {},
      setWeights: {},
      restElapsed: {},
      restCycle: {},
      activeTimer: null,
    }
    data.value.sessions.push(session)
    return session
  }

  function getWeightHistory(exerciseId: string): { date: string; weight: number; setIdx: number }[] {
    if (!exerciseId) return []
    const history: { date: string; weight: number; setIdx: number }[] = []
    for (const s of data.value.sessions) {
      if (!s.completed) continue
      const day = getDay(s.dayId)
      const fallbackMap = new Map<string, string>()
      if (day) {
        for (const item of day.items) {
          if (item.type === 'exercise' && item.exerciseId) {
            fallbackMap.set(item.id, item.exerciseId)
          }
        }
      }
      for (const [key, weight] of Object.entries(s.setWeights ?? {})) {
        if (weight == null) continue
        const sep = key.lastIndexOf(':')
        if (sep <= 0) continue
        const itemId = key.slice(0, sep)
        const setIdx = Number(key.slice(sep + 1))
        if (!Number.isFinite(setIdx)) continue
        const resolvedId = s.exerciseIds?.[itemId] ?? fallbackMap.get(itemId)
        if (resolvedId === exerciseId) {
          history.push({ date: s.date, weight, setIdx })
        }
      }
    }
    return history.sort((a, b) => a.date.localeCompare(b.date) || a.setIdx - b.setIdx)
  }

  function getAllExerciseNames(): string[] {
    return getAllExercises().map((e) => e.name)
  }

  function getAllExercises(): ExerciseOption[] {
    const byId = new Map<string, ExerciseOption>()

    // 1. Ejercicios presentes en rutinas actuales
    for (const d of [...data.value.days, ...data.value.routines]) {
      for (const item of d.items) {
        if (item.type !== 'exercise' || !item.exerciseId) continue
        if (!byId.has(item.exerciseId)) {
          const meta = getExerciseMeta(item.exerciseId)
          if (meta) byId.set(meta.id, meta)
        }
      }
    }

    // 2. Ejercicios con pesos registrados en sesiones completadas (aunque ya no estén en ninguna rutina)
    for (const s of data.value.sessions) {
      if (!s.completed) continue
      for (const [key, weight] of Object.entries(s.setWeights ?? {})) {
        if (weight == null) continue
        const itemId = extractItemIdFromSetKey(key)
        if (!itemId) continue
        const exId = s.exerciseIds?.[itemId]
        if (!exId || byId.has(exId)) continue
        const meta = getExerciseMeta(exId)
        if (meta) byId.set(meta.id, meta)
      }
    }

    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  function exportData(): string {
    return JSON.stringify(data.value, null, 2)
  }

  function importData(
    json: string,
    mode: 'replace' | 'merge' = 'replace',
  ): { ok: boolean; ignoredDays: string[] } {
    try {
      const parsed = JSON.parse(json) as Partial<GymData>
      const incomingDays = Array.isArray(parsed.days) ? parsed.days.map(normalizeDay) : []
      // La app solo soporta los 7 días fijos; el resto se descarta con aviso
      const ignoredDays = [
        ...new Set(
          incomingDays
            .map((d) => d.dayName)
            .filter((name) => !!name && !REQUIRED_DAYS.includes(name)),
        ),
      ]

      if (mode === 'replace') {
        const byName = new Map(incomingDays.map((d) => [d.dayName, d]))
        const next: GymData = {
          version: DATA_VERSION,
          days: REQUIRED_DAYS.map((name) => byName.get(name) ?? emptyDay(name)),
          routines: Array.isArray(parsed.routines)
            ? parsed.routines.map(normalizeRoutine)
            : [],
          sessions: Array.isArray(parsed.sessions)
            ? parsed.sessions.map(normalizeSession)
            : [],
          customExercises: normalizeCustomExercises(parsed.customExercises),
          scheduleHistory: normalizeScheduleHistory(parsed.scheduleHistory),
        }
        migrateExerciseIdentities(next)
        ensureInitialScheduleHistory(next)
        syncScheduleHistory(next, todayKey())
        data.value = next
      } else {
        // Normalizar identidades en los datos entrantes antes de fusionar
        const incomingBundle: GymData = {
          version: DATA_VERSION,
          days: incomingDays,
          routines: Array.isArray(parsed.routines)
            ? parsed.routines.map(normalizeRoutine)
            : [],
          sessions: Array.isArray(parsed.sessions)
            ? parsed.sessions.map(normalizeSession)
            : [],
          customExercises: normalizeCustomExercises(parsed.customExercises),
        }
        migrateExerciseIdentities(incomingBundle)

        // Fusionar ejercicios personalizados sin duplicar por nombre normalizado
        if (!Array.isArray(data.value.customExercises)) {
          data.value.customExercises = []
        }
        const catalog = useExerciseCatalog()
        const localCustomById = new Map(data.value.customExercises.map((c) => [c.id, c]))
        const localCustomByNorm = new Map(
          data.value.customExercises.map((c) => [normalizeExerciseName(c.name), c]),
        )
        const exerciseIdMap = new Map<string, string>()

        for (const incomingCustom of incomingBundle.customExercises ?? []) {
          if (localCustomById.has(incomingCustom.id)) continue
          const norm = normalizeExerciseName(incomingCustom.name)
          const catMatch = catalog.findByNormalizedName(incomingCustom.name)
          if (catMatch) {
            exerciseIdMap.set(incomingCustom.id, toCatalogExerciseId(catMatch.id))
            continue
          }
          const existingNorm = localCustomByNorm.get(norm)
          if (existingNorm) {
            exerciseIdMap.set(incomingCustom.id, existingNorm.id)
            continue
          }
          data.value.customExercises.push(incomingCustom)
          localCustomById.set(incomingCustom.id, incomingCustom)
          if (norm) localCustomByNorm.set(norm, incomingCustom)
        }

        function remapExerciseIdsInDay(d: Day) {
          for (const item of d.items) {
            if (item.type === 'exercise' && item.exerciseId) {
              const mapped = exerciseIdMap.get(item.exerciseId)
              if (mapped) item.exerciseId = mapped
            }
          }
        }
        incomingBundle.days.forEach(remapExerciseIdsInDay)
        incomingBundle.routines.forEach(remapExerciseIdsInDay)

        // Proteger el horario previo local antes de aplicar días entrantes
        ensureInitialScheduleHistory(data.value)

        // Fusionar conservando el id del día local: las sesiones existentes
        // siguen vinculadas a su día (historial y calendario intactos).
        const existingByName = new Map(data.value.days.map((d) => [d.dayName, d]))
        const idMap = new Map<string, string>()
        for (const incoming of incomingBundle.days) {
          const existing = existingByName.get(incoming.dayName)
          if (existing) {
            idMap.set(incoming.id, existing.id)
            existingByName.set(incoming.dayName, { ...incoming, id: existing.id })
          } else {
            existingByName.set(incoming.dayName, incoming)
          }
        }
        data.value.days = REQUIRED_DAYS.map((name) => existingByName.get(name) ?? emptyDay(name))
        syncScheduleHistory(data.value, todayKey())

        // Remapear dayId y exerciseIds de las sesiones entrantes
        const existingIds = new Set(data.value.sessions.map((s) => s.id))
        for (const s of incomingBundle.sessions) {
          if (existingIds.has(s.id)) continue
          const mappedDayId = idMap.get(s.dayId)
          if (mappedDayId) s.dayId = mappedDayId
          if (s.exerciseIds) {
            for (const [itemId, exId] of Object.entries(s.exerciseIds)) {
              const mappedExId = exerciseIdMap.get(exId)
              if (mappedExId) s.exerciseIds[itemId] = mappedExId
            }
          }
          data.value.sessions.push(s)
        }

        // Rutinas libres entrantes: fusionar por id
        const routineIds = new Set(data.value.routines.map((r) => r.id))
        for (const r of incomingBundle.routines) {
          if (!routineIds.has(r.id)) data.value.routines.push(r)
        }

        migrateExerciseIdentities(data.value)
      }
      return { ok: true, ignoredDays }
    } catch {
      return { ok: false, ignoredDays: [] }
    }
  }

  function resetAll() {
    data.value = defaultData()
  }

  function applyRemote(remote: Partial<GymData>) {
    applyingRemote = true
    const next: GymData = {
      version: DATA_VERSION,
      updatedAt: remote.updatedAt,
      days: Array.isArray(remote.days) ? remote.days.map(normalizeDay) : defaultData().days,
      routines: Array.isArray(remote.routines)
        ? remote.routines.map(normalizeRoutine)
        : [],
      sessions: Array.isArray(remote.sessions) ? remote.sessions.map(normalizeSession) : [],
      customExercises: normalizeCustomExercises(remote.customExercises),
      scheduleHistory: normalizeScheduleHistory(remote.scheduleHistory),
    }
    migrateExerciseIdentities(next)
    ensureInitialScheduleHistory(next)
    data.value = next
  }

  return {
    data,
    days,
    routines,
    sessions,
    customExercises,
    scheduleHistory,
    getDay,
    updateDay,
    addItem,
    updateItem,
    removeItem,
    moveItem,
    newExercise,
    newRest,
    resolveExerciseIdentity,
    renameCustomExercise,
    getExerciseMeta,
    addRoutine,
    removeRoutine,
    getActiveSession,
    pendingStaleSessions,
    resolveStaleNow,
    startSession,
    updateSession,
    completeSession,
    isSessionComplete,
    rescueSession,
    deleteSession,
    addManualSession,
    getWeightHistory,
    getAllExerciseNames,
    getAllExercises,
    exportData,
    importData,
    resetAll,
    applyRemote
  }
}
