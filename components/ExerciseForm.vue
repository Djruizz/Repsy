<template>
  <form class="space-y-4" @submit.prevent="handleSubmit">
    <div>
      <label class="label">Nombre del ejercicio</label>
      <div ref="searchRoot" class="relative mt-1.5">
        <div class="flex items-center gap-2">
          <input
            v-model="draft.name"
            type="text"
            class="flex-1 input"
            placeholder="Press de banca"
            @focus="showDropdown = true"
            @input="onNameInput"
          />
          <MuscleBadge :group="draft.muscle_group" class="hidden sm:flex" />
        </div>
        <div
          v-if="showDropdown && (customMatches.length || searchMatches.length)"
          class="absolute left-0 right-0 z-30 mt-1 overflow-y-auto border shadow-xl top-full max-h-60 rounded-xl border-white/10 bg-ink-800"
        >
          <template v-if="customMatches.length">
            <div
              class="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 bg-ink-850/60"
            >
              Tus ejercicios
            </div>
            <button
              v-for="ex in customMatches"
              :key="ex.id"
              type="button"
              class="flex items-center w-full gap-2 px-3 py-2 text-sm text-left transition hover:bg-ink-700"
              :class="
                draft.exerciseId === ex.id
                  ? 'bg-ink-700 text-lime'
                  : 'text-slate-300'
              "
              @mousedown.prevent="selectCustomExercise(ex)"
            >
              <span class="flex-1 truncate">{{ ex.name }}</span>
              <MuscleBadge :group="ex.muscle_group" class="hidden sm:flex" />
              <span
                class="hidden text-[11px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400 sm:inline shrink-0"
              >
                Tuyo
              </span>
            </button>
          </template>

          <template v-if="searchMatches.length">
            <div
              v-if="customMatches.length"
              class="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 bg-ink-850/60 border-t border-white/5"
            >
              Catálogo
            </div>
            <button
              v-for="ex in searchMatches"
              :key="ex.id"
              type="button"
              class="flex items-center w-full gap-2 px-3 py-2 text-sm text-left transition hover:bg-ink-700"
              :class="
                draft.exerciseId === toCatalogExerciseId(ex.id)
                  ? 'bg-ink-700 text-lime'
                  : 'text-slate-300'
              "
              @mousedown.prevent="selectCatalogExercise(ex)"
            >
              <span class="flex-1 truncate">{{ ex.name }}</span>
              <MuscleBadge :group="ex.muscleGroup" class="hidden sm:flex" />
              <span class="hidden text-xs text-slate-500 sm:inline shrink-0">{{
                ex.equipment
              }}</span>
            </button>
          </template>
        </div>
      </div>

      <!-- Aviso contextual al editar el nombre de un ejercicio existente -->
      <div
        v-if="nameChanged"
        class="mt-2 rounded-xl border border-white/10 bg-ink-850/80 p-2.5 space-y-2"
      >
        <template v-if="canRenameOriginal && !pickedFromDropdown">
          <div class="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              class="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition"
              :class="
                !renameCustom
                  ? 'border-lime/40 bg-lime/10 text-lime'
                  : 'border-white/5 bg-white/5 text-slate-400 hover:text-slate-200'
              "
              @click="renameCustom = false"
            >
              Cambiar ejercicio
            </button>
            <button
              type="button"
              class="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition"
              :class="
                renameCustom
                  ? 'border-lime/40 bg-lime/10 text-lime'
                  : 'border-white/5 bg-white/5 text-slate-400 hover:text-slate-200'
              "
              @click="renameCustom = true"
            >
              Renombrar
            </button>
          </div>
          <p class="text-xs text-slate-400">
            {{
              renameCustom
                ? "Actualiza el nombre en todas tus rutinas y conserva su historial."
                : "Conserva el historial del ejercicio anterior por separado."
            }}
          </p>
          <p v-if="renameError" class="text-xs font-medium text-ember">
            {{ renameError }}
          </p>
        </template>
        <p v-else class="text-xs text-slate-400">
          El historial del ejercicio anterior se conservará separado.
        </p>
      </div>
    </div>

    <div ref="groupRoot" class="relative">
      <label class="label">Grupo muscular</label>
      <button
        type="button"
        class="mt-1.5 flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-ink-850 px-3 py-2.5 text-sm text-slate-200 transition hover:border-white/20"
        @click="showGroupDropdown = !showGroupDropdown"
      >
        <MuscleBadge :group="draft.muscle_group" />
        <AppIcon
          name="chevron-down"
          class="w-4 h-4 transition text-slate-500"
          :class="showGroupDropdown ? 'rotate-180' : ''"
        />
      </button>
      <div
        v-if="showGroupDropdown"
        class="absolute left-0 right-0 z-30 mt-1 overflow-y-auto border shadow-xl max-h-56 rounded-xl border-white/10 bg-ink-800"
      >
        <button
          v-for="m in MUSCLE_GROUPS"
          :key="m.id"
          type="button"
          class="flex items-center w-full gap-2 px-3 py-2 text-sm text-left transition hover:bg-ink-700"
          :class="
            draft.muscle_group === m.id
              ? 'bg-ink-700 text-white'
              : 'text-slate-300'
          "
          @click="
            draft.muscle_group = m.id;
            showGroupDropdown = false;
          "
        >
          <span
            class="w-2 h-2 rounded-full shrink-0"
            :style="{ background: m.color }"
          />
          {{ m.label }}
        </button>
      </div>
    </div>

    <div>
      <label class="label">Tipo de serie</label>
      <div class="mt-2 grid grid-cols-2 gap-1.5">
        <button
          v-for="opt in scoreOptions"
          :key="opt.value"
          type="button"
          class="flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition"
          :class="
            draft.score_by === opt.value
              ? 'border-lime/40 bg-lime/10 text-lime'
              : 'border-white/5 bg-white/5 text-slate-400 hover:text-slate-200'
          "
          @click="draft.score_by = opt.value"
        >
          <AppIcon :name="opt.icon" class="w-4 h-4" />
          {{ opt.label }}
        </button>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <div>
        <label class="label">Series</label>
        <input
          v-model.number="draft.sets"
          type="number"
          min="1"
          max="20"
          class="input mt-1.5"
        />
      </div>
      <div v-if="draft.score_by === 'reps'">
        <label class="label">Rango de reps</label>
        <input
          v-model="draft.reps_range"
          class="input mt-1.5"
          placeholder="8-12"
        />
      </div>
      <div v-else>
        <label class="label">Tiempo por serie (seg)</label>
        <input
          v-model.number="draft.time"
          type="number"
          min="1"
          class="input mt-1.5"
          placeholder="45"
        />
      </div>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <div>
        <label class="label">RPE</label>
        <div class="mt-1.5 flex items-center gap-2">
          <input
            v-model.number="draft.rpe"
            type="range"
            min="1"
            max="10"
            step="1"
            class="flex-1 accent-lime"
          />
          <span class="w-8 font-mono text-sm font-bold text-center text-lime">{{
            draft.rpe
          }}</span>
        </div>
      </div>
      <div v-if="draft.score_by === 'reps'">
        <label class="label">Tiempo extra (seg)</label>
        <input
          v-model.number="draft.time"
          type="number"
          min="0"
          class="input mt-1.5"
          placeholder="0"
        />
      </div>
    </div>

    <div>
      <label class="label">Descanso entre series (seg)</label>
      <div class="mt-1.5 flex items-center gap-2">
        <input
          v-model.number="draft.rest_between_sets"
          type="number"
          min="0"
          class="flex-1 input"
          placeholder="90"
        />
        <div class="flex gap-1.5">
          <button
            v-for="p in [60, 90, 120, 180]"
            :key="p"
            type="button"
            class="rounded-lg border px-2.5 py-2 text-xs font-medium transition"
            :class="
              draft.rest_between_sets === p
                ? 'border-lime/40 bg-lime/10 text-lime'
                : 'border-white/5 bg-white/5 text-slate-400 hover:text-slate-200'
            "
            @click="draft.rest_between_sets = p"
          >
            {{ p }}s
          </button>
        </div>
      </div>
    </div>

    <div class="flex justify-end gap-2 pt-1">
      <button type="button" class="btn-ghost" @click="$emit('cancel')">
        Cancelar
      </button>
      <button
        type="submit"
        class="btn-primary"
        :disabled="
          !draft.name.trim() ||
          draft.sets < 1 ||
          draft.time < 0 ||
          draft.rest_between_sets < 0 ||
          (draft.score_by === 'time' && !(draft.time >= 1))
        "
      >
        Guardar
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import {
  onBeforeUnmount,
  onMounted,
  ref,
  reactive,
  watch,
  computed,
} from "vue";
import {
  MUSCLE_GROUPS,
  type CustomExercise,
  type Exercise,
  type ScoreBy,
} from "~/types";
import {
  useExerciseCatalog,
  toCatalogExerciseId,
  isCustomExerciseId,
  normalizeExerciseName,
  type CatalogExercise,
} from "~/composables/useExerciseCatalog";

const props = defineProps<{
  modelValue: Exercise;
  mode?: "add" | "edit";
  customExercises?: CustomExercise[];
  renameError?: string;
}>();
const emit = defineEmits<{
  save: [exercise: Exercise, options: { renameCustom: boolean }];
  cancel: [];
}>();

const { search } = useExerciseCatalog();

const draft = reactive({ ...props.modelValue });
const renameCustom = ref(false);
const pickedFromDropdown = ref(false);

watch(
  () => props.modelValue,
  (v) => {
    Object.assign(draft, v);
    renameCustom.value = false;
    pickedFromDropdown.value = false;
  },
);

const showDropdown = ref(false);
const showGroupDropdown = ref(false);
const searchRoot = ref<HTMLElement | null>(null);
const groupRoot = ref<HTMLElement | null>(null);

const originalExerciseId = computed(() => props.modelValue.exerciseId || "");
const originalName = computed(() => props.modelValue.name || "");
const canRenameOriginal = computed(() =>
  isCustomExerciseId(originalExerciseId.value),
);
const nameChanged = computed(
  () =>
    props.mode === "edit" &&
    draft.name.trim().length > 0 &&
    normalizeExerciseName(draft.name) !==
      normalizeExerciseName(originalName.value),
);

const customMatches = computed(() => {
  const list = props.customExercises ?? [];
  if (!list.length) return [];
  const q = normalizeExerciseName(draft.name);
  if (!q) return list.slice(0, 10);
  return list
    .filter((ex) => normalizeExerciseName(ex.name).includes(q))
    .slice(0, 15);
});

const searchMatches = computed(() => {
  if (!draft.name.trim()) return [];
  return search(draft.name);
});

function onNameInput() {
  showDropdown.value = true;
  pickedFromDropdown.value = false;
}

function selectCatalogExercise(ex: CatalogExercise) {
  draft.exerciseId = toCatalogExerciseId(ex.id);
  draft.name = ex.name;
  draft.muscle_group = ex.muscleGroup;
  pickedFromDropdown.value = true;
  renameCustom.value = false;
  showDropdown.value = false;
}

function selectCustomExercise(ex: CustomExercise) {
  draft.exerciseId = ex.id;
  draft.name = ex.name;
  draft.muscle_group = ex.muscle_group;
  pickedFromDropdown.value = true;
  renameCustom.value = false;
  showDropdown.value = false;
}

function handleSubmit() {
  const shouldRename =
    nameChanged.value &&
    canRenameOriginal.value &&
    !pickedFromDropdown.value &&
    renameCustom.value;
  emit("save", { ...draft }, { renameCustom: shouldRename });
}

function onDocClick(e: MouseEvent) {
  if (
    showDropdown.value &&
    searchRoot.value &&
    !searchRoot.value.contains(e.target as Node)
  ) {
    showDropdown.value = false;
  }
  if (
    showGroupDropdown.value &&
    groupRoot.value &&
    !groupRoot.value.contains(e.target as Node)
  ) {
    showGroupDropdown.value = false;
  }
}

onMounted(() => document.addEventListener("click", onDocClick));
onBeforeUnmount(() => document.removeEventListener("click", onDocClick));

const scoreOptions: { value: ScoreBy; label: string; icon: string }[] = [
  { value: "reps", label: "Repeticiones", icon: "dumbbell" },
  { value: "time", label: "Tiempo", icon: "timer" },
];
</script>
