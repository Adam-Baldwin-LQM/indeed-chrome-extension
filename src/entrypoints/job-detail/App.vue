<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import type { Job, ExtensionMessage } from '@/types';
import { getJob, updateJob } from '../../utils/storage';

/* ── State ───────────────────────────────────────────────── */

const job = ref<Job | null>(null);
const loading = ref(true);
const error = ref('');
const toast = ref<{ message: string; type: 'success' | 'error' } | null>(null);
const refineInstructions = ref('');
const refining = ref(false);

/* ── Lifecycle ───────────────────────────────────────────── */

onMounted(async () => {
  try {
    const params = new URLSearchParams(window.location.search);
    const jobId = params.get('jobId');
    if (!jobId) {
      error.value = 'No job ID provided';
      return;
    }
    const found = await getJob(jobId);
    if (!found) {
      error.value = 'Job not found';
      return;
    }
    job.value = found;
  } catch (err: any) {
    error.value = String(err?.message ?? err);
  } finally {
    loading.value = false;
  }
});

/* ── Computed ────────────────────────────────────────────── */

const editableDraft = computed({
  get: () => job.value?.userDraft || job.value?.aiDraft || '',
  set: (val: string) => {
    if (job.value) job.value.userDraft = val;
  },
});

/* ── Actions ─────────────────────────────────────────────── */

async function saveDraft() {
  if (!job.value) return;
  await updateJob(job.value.id, { userDraft: job.value.userDraft });
  showToast('Draft saved', 'success');
}

async function resendToAi() {
  if (!job.value || !refineInstructions.value.trim()) return;
  refining.value = true;
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'RESEND_TO_AI',
      jobId: job.value.id,
      instructions: refineInstructions.value,
    } as ExtensionMessage);

    if (response?.ok) {
      // Reload job data
      const updated = await getJob(job.value.id);
      if (updated) job.value = updated;
      refineInstructions.value = '';
      showToast('Draft refined by AI', 'success');
    } else {
      showToast(response?.error || 'AI refinement failed', 'error');
    }
  } catch (err: any) {
    showToast(String(err?.message ?? err), 'error');
  } finally {
    refining.value = false;
  }
}

function openJobPage() {
  if (job.value?.url) {
    window.open(job.value.url, '_blank');
  }
}

async function triggerFormFill() {
  if (!job.value) return;
  // Find the Indeed tab and send fill message
  const tabs = await chrome.tabs.query({ url: '*://*.indeed.com/*' });
  if (tabs.length === 0) {
    showToast('No Indeed tab found. Open the job page first.', 'error');
    return;
  }
  try {
    const result = await chrome.tabs.sendMessage(tabs[0].id!, {
      type: 'FILL_APPLICATION',
      data: {
        coverLetter: job.value.userDraft || job.value.aiDraft,
        notes: job.value.applyNotes,
      },
    } as ExtensionMessage);
    if (result?.success) {
      showToast('Form filled! Review and submit manually.', 'success');
    } else {
      showToast(result?.error || 'Could not fill form', 'error');
    }
  } catch (err: any) {
    showToast('Could not reach Indeed page. Make sure the apply form is open.', 'error');
  }
}

async function markApplied() {
  if (!job.value) return;
  await updateJob(job.value.id, {
    status: 'applied',
    applicationStatus: 'applied',
    appliedAt: Date.now(),
  });
  job.value.status = 'applied';
  job.value.applicationStatus = 'applied';
  job.value.appliedAt = Date.now();
  showToast('Marked as applied', 'success');
}

async function dismissJob() {
  if (!job.value) return;
  await updateJob(job.value.id, { status: 'dismissed' });
  job.value.status = 'dismissed';
  showToast('Job dismissed', 'success');
}

function showToast(message: string, type: 'success' | 'error') {
  toast.value = { message, type };
  setTimeout(() => (toast.value = null), 3000);
}
</script>

<template>
  <div class="max-w-3xl mx-auto p-6">
    <!-- Loading / Error states -->
    <div v-if="loading" class="text-center py-12 text-gray-400">Loading...</div>
    <div v-else-if="error" class="text-center py-12 text-red-500">{{ error }}</div>

    <template v-else-if="job">
      <!-- Header -->
      <div class="flex items-start justify-between mb-4">
        <div>
          <h1 class="text-xl font-bold text-gray-900">{{ job.title }}</h1>
          <p class="text-sm text-gray-600 mt-0.5">{{ job.company }} · {{ job.location }}</p>
          <div class="flex flex-wrap gap-1.5 mt-2">
            <span v-if="job.salaryText" class="chip chip-green">💰 {{ job.salaryText }}</span>
            <span v-if="job.jobType" class="chip chip-blue">{{ job.jobType }}</span>
            <span v-if="job.applyType === 'indeed_apply'" class="chip chip-blue">Indeed Apply</span>
            <span v-else class="chip chip-yellow">External</span>
            <span v-if="job.postedRaw" class="chip chip-gray">{{ job.postedRaw }}</span>
            <span
              class="chip"
              :class="{
                'chip-green': job.status === 'approved',
                'chip-red': job.status === 'rejected',
                'chip-blue': job.status === 'applied',
                'chip-yellow': job.status === 'filtering',
                'chip-gray': !['approved','rejected','applied','filtering'].includes(job.status),
              }"
            >
              {{ job.status.replace('_', ' ') }}
            </span>
          </div>
        </div>
      </div>

      <!-- AI Reasoning -->
      <section v-if="job.aiReasoning" class="card mb-4">
        <h2 class="text-sm font-semibold text-gray-800 mb-2">AI Assessment</h2>
        <div class="flex items-center gap-2 mb-2">
          <span v-if="job.aiApproved" class="chip chip-green">✓ Approved</span>
          <span v-else class="chip chip-red">✗ Rejected</span>
        </div>
        <p class="text-sm text-gray-700">{{ job.aiReasoning }}</p>
      </section>

      <!-- Application Instructions -->
      <section v-if="job.applicationInstructions" class="card mb-4 border-l-4 border-l-amber-400">
        <h2 class="text-sm font-semibold text-amber-700 mb-1">⚠ Special Application Instructions</h2>
        <p class="text-sm text-gray-700">{{ job.applicationInstructions }}</p>
      </section>

      <!-- Job Description -->
      <section class="card mb-4">
        <h2 class="text-sm font-semibold text-gray-800 mb-2">Job Description</h2>
        <div class="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed max-h-80 overflow-y-auto">
          {{ job.descriptionFull || job.descriptionSnippet || 'No description available.' }}
        </div>
      </section>

      <!-- Editable Draft -->
      <section class="card mb-4">
        <h2 class="text-sm font-semibold text-gray-800 mb-2">Cover Letter Draft</h2>
        <textarea
          v-model="editableDraft"
          class="textarea"
          rows="10"
          placeholder="No draft yet. Click 'Re-send to AI' to generate one."
        ></textarea>
        <div class="flex gap-2 mt-2">
          <button @click="saveDraft" class="btn btn-primary text-xs">Save Draft</button>
        </div>
      </section>

      <!-- Refine with AI -->
      <section class="card mb-4">
        <h2 class="text-sm font-semibold text-gray-800 mb-2">Refine with AI</h2>
        <textarea
          v-model="refineInstructions"
          class="textarea mb-2"
          rows="2"
          placeholder='e.g. "Make it more casual" or "Emphasize my React experience"'
        ></textarea>
        <button
          @click="resendToAi"
          :disabled="refining || !refineInstructions.trim()"
          class="btn btn-secondary text-xs"
        >
          {{ refining ? 'Refining...' : 'Re-send to AI' }}
        </button>
      </section>

      <!-- Apply Actions -->
      <section class="card mb-4">
        <h2 class="text-sm font-semibold text-gray-800 mb-3">Apply</h2>
        <div class="flex flex-wrap gap-2">
          <button @click="openJobPage" class="btn btn-primary text-xs">Open Job Page</button>
          <button @click="triggerFormFill" class="btn btn-secondary text-xs">Fill Apply Form</button>
          <button
            @click="markApplied"
            :disabled="job.status === 'applied'"
            class="btn btn-success text-xs"
          >
            {{ job.status === 'applied' ? '✓ Applied' : 'Mark as Applied' }}
          </button>
          <button
            @click="dismissJob"
            :disabled="job.status === 'dismissed'"
            class="btn btn-danger text-xs"
          >
            Dismiss
          </button>
        </div>
      </section>

      <!-- Metadata -->
      <div class="text-xs text-gray-400 space-y-0.5">
        <p>Job ID: {{ job.id }}</p>
        <p>Scraped: {{ new Date(job.scrapedAt).toLocaleString() }}</p>
        <p v-if="job.appliedAt">Applied: {{ new Date(job.appliedAt).toLocaleString() }}</p>
      </div>
    </template>

    <!-- Toast -->
    <Transition name="fade">
      <div
        v-if="toast"
        class="toast"
        :class="toast.type === 'success' ? 'toast-success' : 'toast-error'"
      >
        {{ toast.message }}
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
