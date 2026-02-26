<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import type { ScanStatus, ExtensionMessage } from '@/types';
import { jobsStorage, scanStatusStorage, lastScanAtStorage } from '../../utils/storage';

const jobCount = ref(0);
const readyCount = ref(0);
const scanStatus = ref<ScanStatus>('idle');
const lastScanAt = ref(0);

onMounted(async () => {
  const jobs = await jobsStorage.getValue();
  jobCount.value = jobs.length;
  readyCount.value = jobs.filter((j) => ['new', 'approved'].includes(j.status)).length;
  scanStatus.value = await scanStatusStorage.getValue();
  lastScanAt.value = await lastScanAtStorage.getValue();

  jobsStorage.watch((newJobs) => {
    if (newJobs) {
      jobCount.value = newJobs.length;
      readyCount.value = newJobs.filter((j) => ['new', 'approved'].includes(j.status)).length;
    }
  });
  scanStatusStorage.watch((s) => { if (s) scanStatus.value = s; });
});

function triggerScan() {
  chrome.runtime.sendMessage({ type: 'TRIGGER_SCAN' } as ExtensionMessage);
}

function openSettings() {
  chrome.runtime.openOptionsPage();
}

function openSidePanel() {
  // Open side panel via action API (the side panel is configured as default)
  chrome.runtime.sendMessage({ type: 'GET_SCAN_STATUS' } as ExtensionMessage);
  window.close();
}

const lastScanFormatted = computed(() => {
  if (!lastScanAt.value) return 'Never';
  return new Date(lastScanAt.value).toLocaleTimeString();
});
</script>

<template>
  <div class="w-64 p-4 bg-white">
    <h1 class="text-sm font-bold text-gray-900 mb-3">Indeed Assistant</h1>

    <div class="flex items-center gap-2 mb-3">
      <span
        class="w-2 h-2 rounded-full"
        :class="{
          'bg-green-500': scanStatus === 'idle',
          'bg-yellow-500 animate-pulse': scanStatus === 'scanning' || scanStatus === 'processing',
          'bg-red-500': scanStatus === 'error',
        }"
      ></span>
      <span class="text-xs text-gray-600">
        {{ scanStatus === 'idle' ? 'Idle' : scanStatus === 'error' ? 'Error' : 'Working...' }}
      </span>
    </div>

    <div class="grid grid-cols-2 gap-2 mb-3">
      <div class="card text-center">
        <div class="text-lg font-bold text-blue-600">{{ jobCount }}</div>
        <div class="text-[10px] text-gray-500">Total Jobs</div>
      </div>
      <div class="card text-center">
        <div class="text-lg font-bold text-green-600">{{ readyCount }}</div>
        <div class="text-[10px] text-gray-500">Ready</div>
      </div>
    </div>

    <div class="text-[10px] text-gray-400 mb-3">Last scan: {{ lastScanFormatted }}</div>

    <div class="flex flex-col gap-1.5">
      <button @click="triggerScan" :disabled="scanStatus === 'scanning'" class="btn btn-primary w-full text-xs">
        Scan Now
      </button>
      <button @click="openSettings" class="btn btn-secondary w-full text-xs">
        ⚙ Settings
      </button>
    </div>
  </div>
</template>
