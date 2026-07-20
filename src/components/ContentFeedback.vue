<script setup lang="ts">
import { Flag, Trash2 } from "@lucide/vue";
import { onMounted, ref } from "vue";

import {
  contentFeedbackKey,
  deleteContentFeedback,
  type ContentFeedback,
  type FeedbackCategory,
  type FeedbackTarget,
  loadContentFeedback,
  saveContentFeedback,
} from "../learning/content-feedback.ts";

const props = defineProps<{ target: FeedbackTarget }>();
const emit = defineEmits<{
  loaded: [feedback: ContentFeedback];
  saved: [feedback: ContentFeedback];
  removed: [target: FeedbackTarget];
}>();

const open = ref(false);
const loading = ref(true);
const saving = ref(false);
const reported = ref<ContentFeedback>();
const category = ref<FeedbackCategory>("english");
const note = ref("");
const statusMessage = ref("");
const errorMessage = ref("");

onMounted(async () => {
  try {
    reported.value = await loadContentFeedback(props.target);
    if (reported.value) {
      category.value = reported.value.category;
      note.value = reported.value.note ?? "";
      emit("loaded", reported.value);
    }
  } catch {
    errorMessage.value = "暂时无法读取这条内容的本地反馈。";
  } finally {
    loading.value = false;
  }
});

async function save() {
  if (saving.value) return;
  saving.value = true;
  errorMessage.value = "";
  statusMessage.value = "";
  const now = new Date().toISOString();
  const feedback: ContentFeedback = {
    ...props.target,
    schemaVersion: 1,
    id: contentFeedbackKey(props.target),
    category: category.value,
    note: note.value.trim() || undefined,
    status: "pending",
    createdAt: reported.value?.createdAt ?? now,
    updatedAt: now,
  };
  try {
    await saveContentFeedback(feedback);
    reported.value = feedback;
    open.value = false;
    statusMessage.value = props.target.contentType === "expression"
      ? "已记录到当前设备；这条表达将暂停进入本地新学或复习任务。"
      : props.target.contentType === "exercise"
        ? "已记录到当前设备；你可以跳过这项练习继续学习。"
        : "已记录到当前设备。";
    emit("saved", feedback);
  } catch {
    errorMessage.value = "反馈暂时无法保存，请检查浏览器存储权限后重试。";
  } finally {
    saving.value = false;
  }
}

async function remove() {
  if (saving.value) return;
  saving.value = true;
  errorMessage.value = "";
  statusMessage.value = "";
  try {
    await deleteContentFeedback(props.target);
    reported.value = undefined;
    category.value = "english";
    note.value = "";
    open.value = false;
    statusMessage.value = "已撤销本地反馈；内容可在后续任务中再次出现。";
    emit("removed", props.target);
  } catch {
    errorMessage.value = "暂时无法撤销反馈，请稍后重试。";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="mt-6 border-t border-line pt-5" @click.stop>
    <button
      class="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted underline decoration-line underline-offset-4 hover:text-ink disabled:opacity-50"
      type="button"
      :disabled="loading"
      :aria-expanded="open"
      @click="open = !open"
    >
      <Flag :size="16" aria-hidden="true" />
      {{ reported ? "已报告，可修改" : "报告内容问题" }}
    </button>

    <form v-if="open" class="mt-4 rounded-2xl border border-line bg-surface p-4" @submit.prevent="save">
      <p class="font-semibold">这条内容有什么问题？</p>
      <p class="mt-1 text-sm leading-6 text-muted">反馈仅保存在当前设备，尚未发送给维护者。</p>

      <label class="mt-5 block text-sm font-semibold" :for="`feedback-category-${target.contentId}`">
        问题类型
      </label>
      <select
        :id="`feedback-category-${target.contentId}`"
        v-model="category"
        class="mt-2 min-h-11 w-full rounded-xl border border-line bg-paper px-3 text-ink focus:border-ink focus:outline-none"
      >
        <option value="english">英文不自然或有错误</option>
        <option value="translation">中文翻译有问题</option>
        <option v-if="target.contentType === 'exercise'" value="answer">答案或判分有问题</option>
        <option value="difficulty">难度不合适</option>
        <option value="other">其他问题</option>
      </select>

      <label class="mt-4 block text-sm font-semibold" :for="`feedback-note-${target.contentId}`">
        补充说明（可选）
      </label>
      <textarea
        :id="`feedback-note-${target.contentId}`"
        v-model="note"
        class="mt-2 min-h-24 w-full resize-y rounded-xl border border-line bg-paper px-3 py-2 text-ink focus:border-ink focus:outline-none"
        maxlength="300"
        placeholder="例如：两个选项都像正确答案"
      />
      <p class="mt-1 text-right text-xs text-muted">{{ note.length }} / 300</p>

      <div class="mt-5 flex flex-wrap gap-3">
        <button class="secondary-button" type="submit" :disabled="saving">
          {{ saving ? "正在保存…" : "保存反馈" }}
        </button>
        <button
          v-if="reported"
          class="secondary-button text-error"
          type="button"
          :disabled="saving"
          @click="remove"
        >
          <Trash2 :size="16" aria-hidden="true" />
          撤销反馈
        </button>
      </div>
    </form>

    <p v-if="statusMessage" class="mt-3 text-sm leading-6 text-success" role="status">
      {{ statusMessage }}
    </p>
    <p v-if="errorMessage" class="mt-3 text-sm leading-6 text-error" role="status">
      {{ errorMessage }}
    </p>
  </div>
</template>
