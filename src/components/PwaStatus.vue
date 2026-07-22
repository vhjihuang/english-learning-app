<script setup lang="ts">
import { RefreshCw, X } from "@lucide/vue";
import { onMounted, ref } from "vue";

const needRefresh = ref(false);
const offlineReady = ref(false);
const registrationFailed = ref(false);
let registration: ServiceWorkerRegistration | undefined;
let refreshing = false;

function watchInstalling(worker: ServiceWorker) {
  worker.addEventListener("statechange", () => {
    if (worker.state === "redundant") {
      registrationFailed.value = true;
      return;
    }
    if (worker.state !== "installed") return;
    if (navigator.serviceWorker.controller) needRefresh.value = true;
    else offlineReady.value = true;
  });
}

onMounted(async () => {
  if (import.meta.env.DEV) return;
  if (!("serviceWorker" in navigator)) {
    registrationFailed.value = true;
    return;
  }

  try {
    const wasControlled = Boolean(navigator.serviceWorker.controller);
    registration = await navigator.serviceWorker.register(
      `${import.meta.env.BASE_URL}sw.js`,
      { scope: import.meta.env.BASE_URL },
    );
    if (registration.waiting) needRefresh.value = true;
    if (registration.installing) watchInstalling(registration.installing);
    registration.addEventListener("updatefound", () => {
      if (registration?.installing) watchInstalling(registration.installing);
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) window.location.reload();
    });
    void navigator.serviceWorker.ready.then(() => {
      if (!wasControlled && !needRefresh.value) offlineReady.value = true;
    });
  } catch {
    registrationFailed.value = true;
  }
});

function updateServiceWorker() {
  if (!registration?.waiting) return;
  refreshing = true;
  registration.waiting.postMessage({ type: "SKIP_WAITING" });
}

function dismiss() {
  needRefresh.value = false;
  offlineReady.value = false;
  registrationFailed.value = false;
}
</script>

<template>
  <aside
    v-if="needRefresh || offlineReady || registrationFailed"
    class="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl border border-line bg-surface p-4 shadow-xl"
    role="status"
    aria-live="polite"
  >
    <div class="flex items-start gap-3">
      <div class="min-w-0 flex-1">
        <p class="font-semibold">
          {{ registrationFailed ? "离线缓存暂不可用" : needRefresh ? "新版本已准备好" : "离线学习已准备好" }}
        </p>
        <p class="mt-1 text-sm leading-6 text-muted">
          {{ registrationFailed
            ? "当前仍可在线学习；请检查浏览器权限后刷新重试。"
            : needRefresh
              ? "刷新后使用最新课程和功能。"
              : "应用和当前语音资源已保存在这台设备上。" }}
        </p>
      </div>
      <button class="icon-button" type="button" aria-label="关闭提示" @click="dismiss">
        <X :size="18" aria-hidden="true" />
      </button>
    </div>
    <button
      v-if="needRefresh"
      class="primary-button mt-4"
      type="button"
      @click="updateServiceWorker()"
    >
      <RefreshCw :size="18" aria-hidden="true" />
      更新并刷新
    </button>
  </aside>
</template>
