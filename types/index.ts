export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'legs'
  | 'glutes'
  | 'abs'
  | 'calves'
  | 'forearms'
  | 'cardio'
  | 'full_body'
  | 'lats'
  | 'traps'
  | 'mid_back'
  | 'lower_back'
  | 'quadriceps'
  | 'hamstrings'
  | 'adductors'
  | 'abductors'
  | 'neck'

export interface MuscleMeta {
  id: MuscleGroup
  label: string
  color: string
}

export const MUSCLE_GROUPS: MuscleMeta[] = [
  { id: 'chest', label: 'Pecho', color: '#ff7a45' },
  { id: 'back', label: 'Espalda', color: '#5b9dff' },
  { id: 'shoulders', label: 'Hombros', color: '#c6f135' },
  { id: 'biceps', label: 'Bíceps', color: '#f0a040' },
  { id: 'triceps', label: 'Tríceps', color: '#a78bfa' },
  { id: 'legs', label: 'Piernas', color: '#2dd4bf' },
  { id: 'glutes', label: 'Glúteos', color: '#f472b6' },
  { id: 'abs', label: 'Abdominales', color: '#facc15' },
  { id: 'calves', label: 'Pantorrillas', color: '#34d399' },
  { id: 'forearms', label: 'Antebrazos', color: '#fb923c' },
  { id: 'cardio', label: 'Cardio', color: '#f87171' },
  { id: 'full_body', label: 'Cuerpo completo', color: '#94a3b8' },
  { id: 'lats', label: 'Dorsales', color: '#3b82f6' },
  { id: 'traps', label: 'Trapecios', color: '#8b5cf6' },
  { id: 'mid_back', label: 'Espalda media', color: '#6366f1' },
  { id: 'lower_back', label: 'Espalda baja', color: '#4f46e5' },
  { id: 'quadriceps', label: 'Cuádriceps', color: '#06b6d4' },
  { id: 'hamstrings', label: 'Isquiotibiales', color: '#0891b2' },
  { id: 'adductors', label: 'Aductores', color: '#0d9488' },
  { id: 'abductors', label: 'Abductores', color: '#059669' },
  { id: 'neck', label: 'Cuello', color: '#f97316' }
]

export function muscleMeta(id: MuscleGroup): MuscleMeta {
  return MUSCLE_GROUPS.find((m) => m.id === id) ?? MUSCLE_GROUPS[MUSCLE_GROUPS.length - 1]
}

export type ItemType = 'exercise' | 'rest'

export interface BaseItem {
  id: string
  type: ItemType
}

export type ScoreBy = 'reps' | 'time'

export interface CustomExercise {
  id: string
  name: string
  muscle_group: MuscleGroup
}

export interface ExerciseOption {
  id: string
  name: string
  muscle_group: MuscleGroup
  isCustom: boolean
}

export interface Exercise extends BaseItem {
  type: 'exercise'
  /** Identidad canónica del ejercicio (`cat:<catalogId>` o `custom:<uid>`). */
  exerciseId: string
  name: string
  muscle_group: MuscleGroup
  rpe: number
  sets: number
  reps_range: string
  score_by: ScoreBy
  time: number
  rest_between_sets: number
}

export interface Rest extends BaseItem {
  type: 'rest'
  label: string
  duration: number
}

export type RoutineItem = Exercise | Rest

export interface Day {
  id: string
  dayName: string
  routineName: string
  description: string
  warmup: string
  items: RoutineItem[]
  enabled: boolean
}

export type SetState = 'pending' | 'done' | 'skipped'
export type ItemRunState = 'pending' | 'active' | 'done'
export type ActiveTimerKind = 'set-rest' | 'rest-item' | 'set-time'

export interface ActiveTimerState {
  kind: ActiveTimerKind
  itemId: string
  setIdx?: number
  targetMs: number
  /** Timestamp epoch (ms) en que termina si está corriendo */
  endAt?: number
  /** Milisegundos restantes si está pausado */
  pausedRemainingMs?: number
}

export interface RunSession {
  id: string
  dayId: string
  date: string
  startedAt: string
  lastActiveAt?: string
  durationMs: number
  completed: boolean
  manual?: boolean
  itemStates: Record<string, ItemRunState>
  setStates: Record<string, SetState>
  setWeights: Record<string, number>
  /** Snapshot `itemId -> exerciseId` para desacoplar el historial de cambios futuros en la rutina. */
  exerciseIds?: Record<string, string>
  restElapsed: Record<string, number>
  restCycle: Record<string, number>
  activeTimer?: ActiveTimerState | null
}

export interface ScheduleSnapshot {
  /** Fecha local "YYYY-MM-DD" desde la cual aplica este horario. */
  effectiveFrom: string
  /** Nombres de días activos (en orden canónico de WEEKDAYS). */
  activeDays: string[]
}

export interface GymData {
  version: number
  updatedAt?: string
  days: Day[]
  /** Rutinas libres: sin día fijo, corribles en cualquier momento (dayName: ''). */
  routines: Day[]
  sessions: RunSession[]
  /** Ejercicios personalizados creados por el usuario (identidad estable `custom:<uid>`). */
  customExercises?: CustomExercise[]
  /** Historial cronológico de días activos para calcular rachas sin rupturas retroactivas. */
  scheduleHistory?: ScheduleSnapshot[]
}

export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

export interface WeekCell {
  key: string
  date: Date
  today: boolean
  completed: boolean
  day?: Day
}
