<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Eye,
  RotateCcw,
  Volume2,
} from "@lucide/vue";
import { computed, onMounted, ref, watch } from "vue";

import ContentFeedback from "./ContentFeedback.vue";
import { answersMatch } from "../learning/answers.ts";
import { completeDailySessionItems } from "../learning/daily-session.ts";
import { recordExerciseAttempt } from "../learning/exercise-attempts.ts";
import {
  loadReadingProgress,
  saveReadingProgress,
} from "../learning/reading-progress.ts";
import { DEFAULT_TIME_ZONE, localDateForInstant } from "../learning/review.ts";
import { loadLearningPreferences } from "../learning/preferences.ts";
import type { Reading } from "../content/reading.ts";
import { countReadingWords } from "../content/reading.ts";
import { publishedScenarios } from "../content/scenarios.ts";

const props = defineProps<{ reading: Reading }>();
const timeZone = loadLearningPreferences()?.timeZone ?? DEFAULT_TIME_ZONE;

const position = ref(0);
const completedExerciseIds = ref<string[]>([]);
const completedAt = ref<string>();
const revealedSegmentIds = ref<string[]>([]);
const selectedAnswer = ref("");
const fillAnswer = ref("");
const submitted = ref(false);
const outputCompleted = ref(false);
const restoringProgress = ref(true);
const progressMessage = ref("");
const dailySessionMessage = ref("");
const ttsMessage = ref("");
const attemptMessage = ref("");

const wordCount = countReadingWords(props.reading.segments);
const isReading = computed(() => position.value === 0);
const isDone = computed(() => position.value > props.reading.exercises.length);
const currentExercise = computed(() =>
  position.value > 0 && position.value <= props.reading.exercises.length
    ? props.reading.exercises[position.value - 1]
    : undefined,
);
const progressLabel = computed(() => {
  if (isReading.value) return "阅读";
  if (isDone.value) return "完成";
  return `${position.value} / ${props.reading.exercises.length}`;
});
const progressPercent = computed(() =>
  isDone.value
    ? 100
    : Math.round((position.value / (props.reading.exercises.length + 1)) * 100),
);
const linkedScenarioTitles = props.reading.linkedScenarioIds.map(
  (id) => publishedScenarios.find((scenario) => scenario.id === id)?.titleZh ?? id,
);
const answerIsCorrect = computed(() => {
  const exercise = currentExercise.value;
  if (!exercise || exercise.type === "output") return false;
  return answersMatch(
    exercise.type === "multiple_choice" ? selectedAnswer.value : fillAnswer.value,
    exercise.correctAnswer,
  );
});
const canAdvance = computed(() => {
  const exercise = currentExercise.value;
  if (!exercise) return isReading.value;
  if (completedExerciseIds.value.includes(exercise.id)) return true;
  return exercise.type === "output" ? outputCompleted.value : submitted.value;
});

onMounted(async () => {
  try {
    const saved = await loadReadingProgress(props.reading.id, props.reading.contentVersion);
    if (saved) {
      const exerciseIds = new Set(props.reading.exercises.map(({ id }) => id));
      position.value = Math.min(saved.position, props.reading.exercises.length + 1);
      completedExerciseIds.value = saved.completedExerciseIds.filter((id) =>
        exerciseIds.has(id),
      );
      completedAt.value = saved.completedAt;
    }
  } catch {
    progressMessage.value = "无法使用本地阅读进度；本页仍可继续，刷新后可能丢失。";
  } finally {
    restoringProgress.value = false;
  }
});

watch(position, () => {
  if (!restoringProgress.value) void persistProgress();
});

async function persistProgress() {
  try {
    await saveReadingProgress({
      readingId: props.reading.id,
      contentVersion: props.reading.contentVersion,
      position: position.value,
      completedExerciseIds: completedExerciseIds.value,
      completedAt: completedAt.value,
      updatedAt: new Date().toISOString(),
    });
    progressMessage.value = "";
  } catch {
    progressMessage.value = "无法使用本地阅读进度；本页仍可继续，刷新后可能丢失。";
  }
}

async function markDailyReadingComplete(completedAt: string) {
  try {
    await completeDailySessionItems(
      localDateForInstant(new Date(completedAt), timeZone),
      [`reading:${props.reading.id}`],
      completedAt,
    );
    dailySessionMessage.value = "";
  } catch {
    dailySessionMessage.value = "阅读进度已保存，但今日任务完成状态暂未更新。";
  }
}

function toggleTranslation(segmentId: string) {
  revealedSegmentIds.value = revealedSegmentIds.value.includes(segmentId)
    ? revealedSegmentIds.value.filter((id) => id !== segmentId)
    : [...revealedSegmentIds.value, segmentId];
}

function speak(text: string) {
  if (!("speechSynthesis" in window)) {
    ttsMessage.value = "当前浏览器不支持朗读，请直接阅读英文。";
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.onend = () => {
    ttsMessage.value = "";
  };
  utterance.onerror = () => {
    ttsMessage.value = "朗读暂时不可用，但不影响继续学习。";
  };
  ttsMessage.value = "正在朗读…";
  window.speechSynthesis.speak(utterance);
}

function resetExerciseState() {
  selectedAnswer.value = "";
  fillAnswer.value = "";
  submitted.value = false;
  outputCompleted.value = false;
  attemptMessage.value = "";
}

function advance() {
  if (isReading.value) {
    position.value = 1;
    return;
  }
  const exercise = currentExercise.value;
  if (!exercise || !canAdvance.value) return;
  if (!completedExerciseIds.value.includes(exercise.id)) {
    completedExerciseIds.value = [...completedExerciseIds.value, exercise.id];
  }
  if (position.value === props.reading.exercises.length) {
    completedAt.value = new Date().toISOString();
    void markDailyReadingComplete(completedAt.value);
  }
  position.value += 1;
  resetExerciseState();
}

function goBack() {
  if (position.value === 0) return;
  position.value -= 1;
  resetExerciseState();
}

function restart() {
  completedExerciseIds.value = [];
  completedAt.value = undefined;
  revealedSegmentIds.value = [];
  resetExerciseState();
  position.value = 0;
}

async function submitAnswer() {
  const exercise = currentExercise.value;
  if (!exercise || exercise.type === "output" || submitted.value) return;
  const answer = exercise.type === "multiple_choice" ? selectedAnswer.value : fillAnswer.value;
  submitted.value = true;
  attemptMessage.value = "";
  try {
    await recordExerciseAttempt({
      collectionType: "reading",
      collectionId: props.reading.id,
      contentVersion: props.reading.contentVersion,
      exerciseId: exercise.id,
      exerciseType: exercise.type,
      correct: answersMatch(answer, exercise.correctAnswer),
      attemptedAt: new Date().toISOString(),
    });
  } catch {
    attemptMessage.value = "答案已检查，但这次结果未能保存到本地统计。";
  }
}

function handleExerciseFeedback(exerciseId: string) {
  if (!completedExerciseIds.value.includes(exerciseId)) {
    completedExerciseIds.value = [...completedExerciseIds.value, exerciseId];
  }
}

function choiceClasses(option: string) {
  if (!submitted.value) {
    return selectedAnswer.value === option ? "border-ink bg-ink text-white" : "";
  }
  const exercise = currentExercise.value;
  if (exercise?.type !== "multiple_choice") return "";
  if (option === exercise.correctAnswer) return "border-success bg-success-soft text-success";
  if (option === selectedAnswer.value) return "border-error bg-error-soft text-error";
  return "opacity-55";
}
</script>

<template>
  <main class="min-h-svh bg-paper px-4 py-5 sm:px-6 sm:py-8">
    <div class="mx-auto flex min-h-[calc(100svh-2.5rem)] max-w-2xl flex-col sm:min-h-[calc(100svh-4rem)]">
      <section v-if="restoringProgress" class="flex flex-1 flex-col justify-center py-12" role="status">
        <p class="eyebrow">本地进度</p>
        <p class="mt-4 text-2xl font-semibold">正在恢复阅读进度…</p>
      </section>

      <template v-else>
        <header class="mb-8 flex items-center gap-4" aria-label="阅读进度">
          <a
            v-if="isReading"
            class="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition hover:border-ink"
            href="?scenario=dining"
            aria-label="返回场景学习"
          >
            <ArrowLeft :size="19" aria-hidden="true" />
          </a>
          <button
            v-else-if="!isDone"
            class="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition hover:border-ink"
            type="button"
            aria-label="返回上一步"
            @click="goBack"
          >
            <ArrowLeft :size="19" aria-hidden="true" />
          </button>
          <div class="flex-1">
            <div class="mb-2 flex items-center justify-between text-xs font-semibold text-muted">
              <span>{{ reading.titleZh }}</span>
              <span>{{ progressLabel }}</span>
            </div>
            <div class="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <div
                class="h-full rounded-full bg-accent transition-[width] duration-300"
                :style="{ width: `${progressPercent}%` }"
              />
            </div>
          </div>
        </header>

        <p
          v-if="progressMessage"
          class="mb-6 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ progressMessage }}
        </p>

        <p
          v-if="dailySessionMessage"
          class="mb-6 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ dailySessionMessage }}
        </p>

        <p
          v-if="attemptMessage"
          class="mb-6 rounded-2xl bg-error-soft px-4 py-3 text-sm leading-6 text-error"
          role="status"
        >
          {{ attemptMessage }}
        </p>

        <section v-if="isReading" class="pb-8">
          <p class="eyebrow">微阅读 · {{ reading.level }} · {{ wordCount }} 词</p>
          <h1 class="mt-4 text-5xl leading-[1.05] font-semibold tracking-[-0.045em] sm:text-6xl">
            {{ reading.titleZh }}
          </h1>
          <p class="mt-6 text-lg leading-8 text-muted">{{ reading.purposeZh }}</p>
          <p class="mt-3 text-sm font-semibold text-muted">
            关联场景：{{ linkedScenarioTitles.join(" · ") }}
          </p>

          <div class="mt-10 border-t border-line">
            <article
              v-for="segment in reading.segments"
              :key="segment.id"
              class="border-b border-line py-7"
            >
              <p class="sentence-type text-2xl leading-10 sm:text-3xl sm:leading-11" lang="en">
                {{ segment.text }}
              </p>
              <p
                v-if="revealedSegmentIds.includes(segment.id)"
                class="mt-4 text-base leading-7 text-muted"
                lang="zh-CN"
              >
                {{ segment.textZh }}
              </p>
              <div class="mt-5 flex flex-wrap gap-3">
                <button class="secondary-button" type="button" @click="toggleTranslation(segment.id)">
                  <Eye :size="17" aria-hidden="true" />
                  {{ revealedSegmentIds.includes(segment.id) ? "隐藏中文" : "显示中文" }}
                </button>
                <button class="secondary-button" type="button" @click="speak(segment.text)">
                  <Volume2 :size="17" aria-hidden="true" />
                  朗读本段
                </button>
              </div>
              <ContentFeedback
                :target="{
                  collectionType: 'reading',
                  collectionId: reading.id,
                  contentVersion: reading.contentVersion,
                  contentType: 'reading_segment',
                  contentId: segment.id,
                }"
              />
            </article>
          </div>

          <p v-if="ttsMessage" class="mt-4 text-sm text-muted" role="status">{{ ttsMessage }}</p>

          <div class="mt-8 border-y border-line py-6">
            <p class="text-sm font-semibold text-muted">核心句型</p>
            <p class="sentence-type mt-2 text-2xl" lang="en">{{ reading.corePattern.pattern }}</p>
            <p class="mt-3 leading-7 text-muted">{{ reading.corePattern.explanationZh }}</p>
            <p class="mt-5 text-sm leading-7 text-muted">
              目标词：{{ reading.targetWords.join(" · ") }}
            </p>
          </div>

          <button class="primary-button mt-10" type="button" @click="advance">
            开始理解练习
            <ArrowRight :size="19" aria-hidden="true" />
          </button>
        </section>

        <section v-else-if="currentExercise" class="flex flex-1 flex-col py-8">
          <p class="eyebrow">阅读练习 {{ position }} / {{ reading.exercises.length }}</p>
          <h1 class="mt-4 text-3xl leading-tight font-semibold sm:text-4xl">
            {{ currentExercise.promptZh }}
          </h1>
          <p class="mt-3 text-base leading-7 text-muted" lang="en">{{ currentExercise.prompt }}</p>

          <div v-if="currentExercise.type === 'multiple_choice'" class="mt-8 grid gap-3">
            <button
              v-for="option in currentExercise.options"
              :key="option"
              class="min-h-14 rounded-2xl border border-line bg-surface px-5 py-4 text-left text-lg transition"
              :class="choiceClasses(option)"
              type="button"
              :disabled="submitted"
              @click="selectedAnswer = option"
            >
              <span lang="en">{{ option }}</span>
            </button>
          </div>

          <div v-else-if="currentExercise.type === 'fill_blank'" class="mt-8">
            <p class="sentence-type text-3xl leading-tight sm:text-4xl" lang="en">
              {{ currentExercise.text }}
            </p>
            <label class="mt-7 block text-sm font-semibold" for="reading-fill-answer">
              填写缺少的英文单词
            </label>
            <input
              id="reading-fill-answer"
              v-model="fillAnswer"
              class="mt-3 min-h-13 w-full rounded-2xl border border-line bg-surface px-4 py-3 text-lg transition focus:border-ink"
              :class="submitted ? (answerIsCorrect ? 'border-success' : 'border-error') : ''"
              type="text"
              autocomplete="off"
              autocapitalize="none"
              :disabled="submitted"
              @keyup.enter="submitAnswer"
            />
          </div>

          <div v-else class="mt-8 border-y border-line py-7">
            <p v-if="!outputCompleted" class="text-lg leading-8">
              先用简单英语说出故事主线，不确定也可以只说记得的部分。
            </p>
            <template v-else>
              <p class="eyebrow mb-3">参考复述</p>
              <p class="sentence-type text-2xl leading-9 sm:text-3xl" lang="en">
                {{ currentExercise.sampleAnswer }}
              </p>
            </template>
            <button
              class="secondary-button mt-6"
              type="button"
              :disabled="outputCompleted"
              @click="outputCompleted = true"
            >
              <Check :size="18" aria-hidden="true" />
              {{ outputCompleted ? "已完成" : "我已尝试复述" }}
            </button>
            <p class="mt-4 text-sm leading-6 text-muted">
              只记录主动完成，不评价发音，也不要求与参考复述逐字一致。
            </p>
          </div>

          <div
            v-if="submitted"
            class="mt-6 rounded-2xl px-4 py-3 text-sm leading-6"
            :class="answerIsCorrect ? 'bg-success-soft text-success' : 'bg-error-soft text-error'"
            role="status"
          >
            <strong>{{ answerIsCorrect ? "回答正确。" : "再看一下正确答案。" }}</strong>
            <span v-if="!answerIsCorrect && currentExercise.type !== 'output'" lang="en">
              正确答案：{{ currentExercise.correctAnswer }}
            </span>
          </div>

          <ContentFeedback
            :target="{
              collectionType: 'reading',
              collectionId: reading.id,
              contentVersion: reading.contentVersion,
              contentType: 'exercise',
              contentId: currentExercise.id,
            }"
            @loaded="handleExerciseFeedback(currentExercise.id)"
            @saved="handleExerciseFeedback(currentExercise.id)"
          />

          <div class="mt-auto pt-10">
            <button
              v-if="!canAdvance && currentExercise.type !== 'output'"
              class="primary-button"
              type="button"
              :disabled="currentExercise.type === 'multiple_choice' ? !selectedAnswer : !fillAnswer.trim()"
              @click="submitAnswer"
            >
              检查答案
            </button>
            <button v-else class="primary-button" type="button" :disabled="!canAdvance" @click="advance">
              {{ position === reading.exercises.length ? "完成阅读" : "下一项" }}
              <ArrowRight :size="19" aria-hidden="true" />
            </button>
          </div>
        </section>

        <section v-else class="flex flex-1 flex-col justify-center py-8">
          <div class="grid size-16 place-items-center rounded-full bg-success-soft text-success">
            <CircleCheck :size="32" aria-hidden="true" />
          </div>
          <p class="eyebrow mt-8">微阅读完成</p>
          <h1 class="mt-4 text-5xl leading-[1.05] font-semibold tracking-[-0.045em] sm:text-6xl">
            你读完了《{{ reading.titleZh }}》。
          </h1>
          <p class="mt-6 max-w-lg text-lg leading-8 text-muted">
            你完成了逐段阅读、理解、填空和一次复述。
          </p>
          <button class="primary-button mt-10 sm:max-w-xs" type="button" @click="restart">
            <RotateCcw :size="18" aria-hidden="true" />
            重新阅读
          </button>
        </section>
      </template>
    </div>
  </main>
</template>
