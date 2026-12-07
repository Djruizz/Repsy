<template>
  <div v-if="day" class="space-y-6">
    <DayHeader
      :is-edit="isEdit"
      :has-items="day.items.length > 0"
      :already-run-today="alreadyRunToday"
      :has-active-session="!!activeSession"
      :back-label="isFreeRoutine ? 'Libres' : 'Rutina'"
      @back="goBack"
      @edit="enterEdit"
      @done="exitEdit"
      @run="navigateTo(`/correr/${day.id}`)"
    />

    <!-- VIEW MODE -->
    <template v-if="!isEdit">
      <DaySummary :day="day" />
      <DayWarmup :model-value="day.warmup" />
      <DayRoutineList :items="day.items" @add="enterEdit" />
    </template>

    <!-- EDIT MODE -->
    <template v-else>
      <DayEditSummary :day="day" />
      <DayWarmup v-model="day.warmup" editable />
      <DayEditRoutine
        :items="day.items"
        @move="move"
        @edit="openEditItem"
        @remove="removeItem"
        @add-exercise="openAdd('exercise')"
        @add-rest="openAdd('rest')"
      />
    </template>
  </div>

  <DayNotFoundState v-else @back="navigateTo('/')" />

  <BaseModal v-if="modal" :open="true" :title="modalTitle" @close="closeModal">
    <ExerciseForm
      v-if="modal.type === 'exercise'"
      :model-value="modal.item as Exercise"
      :mode="modal.mode"
      :custom-exercises="customExercises"
      :rename-error="renameError"
      @save="saveExercise"
      @cancel="closeModal"
    />
    <RestForm
      v-else
      :model-value="modal.item as Rest"
      @save="saveRest"
      @cancel="closeModal"
    />
  </BaseModal>
</template>

<script setup lang="ts">
import { type Exercise, type Rest, type RoutineItem } from "~/types";
import {
  localDayKey,
  todayKey as todayLocalKey,
} from "~/composables/useCalendar";

const route = useRoute();
const router = useRouter();
const {
  getDay,
  addItem,
  updateItem,
  removeItem: deleteItem,
  moveItem,
  newExercise,
  newRest,
  customExercises,
  resolveExerciseIdentity,
  renameCustomExercise,
  sessions,
  getActiveSession,
} = useGymData();

const day = computed(() => getDay(String(route.params.id)));
const isEdit = computed(() => route.query.edit !== undefined);
const isFreeRoutine = computed(() => day.value?.dayName === "");

function goBack() {
  navigateTo(isFreeRoutine.value ? "/rutinas" : "/");
}

const todayKey = computed(() => todayLocalKey());
const alreadyRunToday = computed(() =>
  sessions.value.some(
    (s) =>
      s.dayId === day.value?.id &&
      s.completed &&
      localDayKey(s.date) === todayKey.value,
  ),
);
const activeSession = computed(() =>
  day.value ? getActiveSession(day.value.id) : undefined,
);

function enterEdit() {
  router.push({ path: route.path, query: { edit: "" } });
}
function exitEdit() {
  router.push({ path: route.path });
}

interface ModalState {
  type: "exercise" | "rest";
  mode: "add" | "edit";
  item: Exercise | Rest;
}
const modal = ref<ModalState | null>(null);
const renameError = ref("");
const modalTitle = computed(() => {
  if (!modal.value) return "";
  const verb = modal.value.mode === "add" ? "Añadir" : "Editar";
  return `${verb} ${modal.value.type === "exercise" ? "ejercicio" : "descanso"}`;
});

function closeModal() {
  modal.value = null;
  renameError.value = "";
}

function openAdd(type: "exercise" | "rest") {
  renameError.value = "";
  modal.value = {
    type,
    mode: "add",
    item: type === "exercise" ? newExercise() : newRest(),
  };
}
function openEditItem(item: RoutineItem) {
  renameError.value = "";
  modal.value = { type: item.type, mode: "edit", item: { ...item } };
}

function saveExercise(ex: Exercise, options?: { renameCustom: boolean }) {
  renameError.value = "";
  const clamped: Exercise = {
    ...ex,
    name: ex.name.trim(),
    sets: Math.max(1, Math.round(ex.sets || 1)),
    rpe: Math.max(1, Math.min(10, Math.round(ex.rpe || 7))),
    time:
      ex.score_by === "time"
        ? Math.max(1, Math.round(ex.time || 0))
        : Math.max(0, Math.round(ex.time || 0)),
    rest_between_sets: Math.max(0, Math.round(ex.rest_between_sets || 0)),
  };

  if (modal.value?.mode === "edit" && options?.renameCustom) {
    const originalId = (modal.value.item as Exercise).exerciseId;
    const res = renameCustomExercise(
      originalId,
      clamped.name,
      clamped.muscle_group,
    );
    if (!res.ok) {
      renameError.value =
        res.reason === "duplicate"
          ? "Ya existe un ejercicio con ese nombre. Elige \"Cambiar ejercicio\" para vincularlo."
          : "Ingresa un nombre válido.";
      return;
    }
    updateItem(day.value!.id, clamped.id, {
      ...clamped,
      exerciseId: originalId,
    });
    closeModal();
    return;
  }

  const identity = resolveExerciseIdentity(
    clamped.name,
    clamped.muscle_group,
    clamped.exerciseId,
  );
  const resolved: Exercise = {
    ...clamped,
    exerciseId: identity.exerciseId,
    name: identity.name,
    muscle_group: identity.muscle_group,
  };

  if (modal.value?.mode === "add") addItem(day.value!.id, resolved);
  else updateItem(day.value!.id, resolved.id, resolved);
  closeModal();
}
function saveRest(r: Rest) {
  const clamped: Rest = {
    ...r,
    duration: Math.max(1, Math.round(r.duration || 90)),
  }
  if (modal.value?.mode === "add") addItem(day.value!.id, clamped);
  else updateItem(day.value!.id, clamped.id, clamped);
  modal.value = null;
}
function removeItem(id: string) {
  deleteItem(day.value!.id, id);
}
function move(id: string, dir: -1 | 1) {
  moveItem(day.value!.id, id, dir);
}
</script>
