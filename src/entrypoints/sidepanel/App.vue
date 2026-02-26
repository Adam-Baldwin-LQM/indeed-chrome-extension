<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import type { Job, ExtensionMessage, ScanStatus } from '@/types';
import { jobsStorage, scanStatusStorage, lastScanAtStorage } from '../../utils/storage';

/* ── State ───────────────────────────────────────────────── */

const jobs = ref<Job[]>([]);
const scanStatus = ref<ScanStatus>('idle');
const lastScanAt = ref(0);
const activeTab = ref<'ready' | 'applied' | 'rejected' | 'all'>('ready');
const searchQuery = ref('');

/* ── Lifecycle ───────────────────────────────────────────── */

onMounted(async () => {
  jobs.value = await jobsStorage.getValue();
  scanStatus.value = await scanStatusStorage.getValue();
  lastScanAt.value = await lastScanAtStorage.getValue();

  // Watch for storage changes (from background updates)
  jobsStorage.watch((newJobs) => {
    if (newJobs) jobs.value = newJobs;
  });
  scanStatusStorage.watch((s) => {
    if (s) scanStatus.value = s;
  });
  lastScanAtStorage.watch((t) => {
    if (t !== null) lastScanAt.value = t;
  });
});

/* ── Computed ────────────────────────────────────────────── */

const filteredJobs = computed(() => {
  let list = jobs.value;

  // Tab filter
  switch (activeTab.value) {
    case 'ready':
      list = list.filter((j) => ['new', 'approved', 'filtering'].includes(j.status));
      break;
    case 'applied':
      list = list.filter((j) => j.status === 'applied' || j.status === 'in_progress');
      break;
    case 'rejected':
      list = list.filter((j) => j.status === 'rejected' || j.status === 'dismissed');
      break;
    case 'all':
      break;
  }

  // Search filter
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase();
    list = list.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.descriptionSnippet.toLowerCase().includes(q),
    );
  }

  // Sort: newest first
  return list.sort((a, b) => b.scrapedAt - a.scrapedAt);
});

const lastScanFormatted = computed(() => {
  if (!lastScanAt.value) return 'Never';
  return new Date(lastScanAt.value).toLocaleString();
});

const tabCounts = computed(() => ({
  ready: jobs.value.filter((j) => ['new', 'approved', 'filtering'].includes(j.status)).length,
  applied: jobs.value.filter((j) => j.status === 'applied' || j.status === 'in_progress').length,
  rejected: jobs.value.filter((j) => j.status === 'rejected' || j.status === 'dismissed').length,
  all: jobs.value.length,
}));

/* ── Actions ─────────────────────────────────────────────── */

function triggerScan() {
  chrome.runtime.sendMessage({ type: 'TRIGGER_SCAN' } as ExtensionMessage);
}

function openJobDetail(jobId: string) {
  chrome.runtime.sendMessage({ type: 'OPEN_JOB_DETAIL', jobId } as ExtensionMessage);
}

function openSettings() {
  chrome.runtime.openOptionsPage();
}

/* ── Helpers ──────────────────────────────────────────────── */

function statusChipClass(job: Job): string {
  switch (job.status) {
    case 'approved': return 'chip-green';
    case 'rejected': return 'chip-red';
    case 'applied': return 'chip-blue';
    case 'filtering': return 'chip-yellow';
    case 'dismissed': return 'chip-gray';
    case 'in_progress': return 'chip-yellow';
    default: return 'chip-gray';
  }
}

function statusLabel(job: Job): string {
  switch (job.status) {
    case 'new': return 'New';
    case 'filtering': return 'AI Processing';
    case 'approved': return 'Approved';
    case 'rejected': return 'Rejected';
    case 'applied': return 'Applied';
    case 'in_progress': return 'In Progress';
    case 'dismissed': return 'Dismissed';
    default: return job.status;
  }
}

function timeAgo(epoch: number): string {
  const diff = Date.now() - epoch;
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
</script>

<template>
  <div class="flex flex-col h-screen bg-gray-50">
    <!-- Header -->
    <header class="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between shrink-0">
      <h1 class="text-base font-semibold text-gray-900">Indeed Assistant</h1>
      <div class="flex items-center gap-2">
        <button @click="triggerScan" :disabled="scanStatus === 'scanning'" class="btn btn-primary text-xs">
          {{ scanStatus === 'scanning' ? 'Scanning...' : scanStatus === 'processing' ? 'Processing...' : 'Scan Now' }}
        </button>
        <button @click="openSettings" class="btn btn-secondary text-xs" title="Settings">⚙</button>
      </div>
    </header>

    <!-- Scan status bar -->
    <div class="px-4 py-1.5 text-xs text-gray-500 bg-gray-100 border-b border-gray-200 flex items-center gap-2 shrink-0">
      <span
        class="w-2 h-2 rounded-full"
        :class="{
          'bg-green-500': scanStatus === 'idle',
          'bg-yellow-500 animate-pulse': scanStatus === 'scanning' || scanStatus === 'processing',
          'bg-red-500': scanStatus === 'error',
        }"
      ></span>
      <span>{{ scanStatus === 'idle' ? 'Idle' : scanStatus === 'error' ? 'Error' : 'Working...' }}</span>
      <span class="ml-auto">Last: {{ lastScanFormatted }}</span>
    </div>

    <!-- Tabs -->
    <nav class="flex border-b border-gray-200 bg-white shrink-0">
      <button
        v-for="tab in (['ready', 'applied', 'rejected', 'all'] as const)"
        :key="tab"
        @click="activeTab = tab"
        class="flex-1 px-2 py-2 text-xs font-medium text-center capitalize border-b-2 transition-colors"
        :class="activeTab === tab ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'"
      >
        {{ tab }} ({{ tabCounts[tab] }})
      </button>
    </nav>

    <!-- Search -->
    <div class="px-3 py-2 bg-white border-b border-gray-200 shrink-0">
      <input
        v-model="searchQuery"
        type="text"
        placeholder="Search jobs..."
        class="input text-xs"
      />
    </div>

    <!-- Job list -->
    <div class="flex-1 overflow-y-auto">
      <div v-if="filteredJobs.length === 0" class="p-8 text-center text-gray-400 text-sm">
        No jobs found.
      </div>
      <div
        v-for="job in filteredJobs"
        :key="job.id"
        @click="openJobDetail(job.id)"
        class="px-4 py-3 border-b border-gray-100 hover:bg-blue-50 cursor-pointer transition-colors"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <h3 class="text-sm font-medium text-gray-900 truncate">{{ job.title }}</h3>
            <p class="text-xs text-gray-600 mt-0.5">{{ job.company }}</p>
          </div>
          <span class="chip shrink-0" :class="statusChipClass(job)">
            {{ statusLabel(job) }}
          </span>
        </div>
        <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span v-if="job.location" class="chip chip-gray">📍 {{ job.location }}</span>
          <span v-if="job.salaryText" class="chip chip-green">💰 {{ job.salaryText }}</span>
          <span v-if="job.applyType === 'indeed_apply'" class="chip chip-blue">Indeed Apply</span>
          <span v-if="job.applyType === 'external'" class="chip chip-yellow">External</span>
          <span v-if="job.postedRaw" class="chip chip-gray">{{ job.postedRaw }}</span>
        </div>
        <p v-if="job.descriptionSnippet" class="mt-1 text-xs text-gray-500 line-clamp-2">
          {{ job.descriptionSnippet }}
        </p>
        <div class="mt-1 text-[10px] text-gray-400">
          Scraped {{ timeAgo(job.scrapedAt) }}
        </div>
      </div>
    </div>
  </div>
</template>
