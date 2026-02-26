<script setup lang="ts">
import { ref, onMounted, watch } from 'vue';
import type { Settings, OpenAiModel } from '@/types';
import { DEFAULT_SETTINGS } from '@/types';
import { getSettings, saveSettings } from '../../utils/storage';

/* ── State ───────────────────────────────────────────────── */

const settings = ref<Settings>({ ...DEFAULT_SETTINGS });
const toast = ref<{ message: string; type: 'success' | 'error' } | null>(null);
const saving = ref(false);
const showApiKey = ref(false);

// Tag input helpers
const newInterestedTech = ref('');
const newDislikedTech = ref('');
const newNegativeRule = ref('');

const modelOptions: OpenAiModel[] = ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'o3-mini'];

/* ── Lifecycle ───────────────────────────────────────────── */

onMounted(async () => {
  settings.value = await getSettings();
});

/* ── Auto-save with debounce ─────────────────────────────── */

let saveTimer: ReturnType<typeof setTimeout> | null = null;

watch(settings, () => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => doSave(), 800);
}, { deep: true });

async function doSave() {
  try {
    saving.value = true;
    await saveSettings(settings.value);
    showToast('Settings saved', 'success');
  } catch (err: any) {
    showToast(`Save failed: ${err.message}`, 'error');
  } finally {
    saving.value = false;
  }
}

/* ── Tag management ──────────────────────────────────────── */

function addTag(list: string[], value: string, inputRef: { value: string }) {
  const trimmed = value.trim();
  if (trimmed && !list.includes(trimmed)) {
    list.push(trimmed);
    inputRef.value = '';
  }
}

function removeTag(list: string[], index: number) {
  list.splice(index, 1);
}

/* ── Toast ───────────────────────────────────────────────── */

function showToast(message: string, type: 'success' | 'error') {
  toast.value = { message, type };
  setTimeout(() => (toast.value = null), 3000);
}

/* ── API key masking ─────────────────────────────────────── */

function maskedKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return key.slice(0, 4) + '•'.repeat(key.length - 8) + key.slice(-4);
}
</script>

<template>
  <div class="max-w-2xl mx-auto p-6">
    <h1 class="text-xl font-bold text-gray-900 mb-6">Indeed Assistant Settings</h1>

    <!-- AI Configuration -->
    <section class="card mb-4">
      <h2 class="text-sm font-semibold text-gray-800 mb-3">AI Configuration</h2>

      <div class="mb-3">
        <label class="label">OpenAI API Key</label>
        <div class="flex gap-2">
          <input
            v-if="showApiKey"
            v-model="settings.openAiApiKey"
            type="text"
            class="input flex-1"
            placeholder="sk-..."
          />
          <input
            v-else
            :value="maskedKey(settings.openAiApiKey)"
            type="text"
            class="input flex-1"
            readonly
            @click="showApiKey = true"
            placeholder="Click to enter API key"
          />
          <button @click="showApiKey = !showApiKey" class="btn btn-secondary text-xs">
            {{ showApiKey ? 'Hide' : 'Show' }}
          </button>
        </div>
      </div>

      <div class="mb-3">
        <label class="label">Model</label>
        <select v-model="settings.openAiModel" class="input">
          <option v-for="m in modelOptions" :key="m" :value="m">{{ m }}</option>
        </select>
      </div>

      <div class="mb-3">
        <label class="label">Custom Prompt Instructions</label>
        <textarea
          v-model="settings.customPromptInstructions"
          class="textarea"
          rows="3"
          placeholder='e.g. "Write like I talk. Be direct and friendly."'
        ></textarea>
      </div>

      <div>
        <label class="label">Negative Style Rules</label>
        <div class="flex flex-wrap gap-1 mb-2">
          <span
            v-for="(rule, i) in settings.negativeStyleRules"
            :key="i"
            class="chip chip-red cursor-pointer"
            @click="removeTag(settings.negativeStyleRules, i)"
            title="Click to remove"
          >
            {{ rule }} ×
          </span>
        </div>
        <div class="flex gap-2">
          <input
            v-model="newNegativeRule"
            class="input flex-1"
            placeholder='e.g. "Never use em dashes"'
            @keydown.enter="addTag(settings.negativeStyleRules, newNegativeRule, newNegativeRule as any); newNegativeRule = ''"
          />
          <button @click="addTag(settings.negativeStyleRules, newNegativeRule, newNegativeRule as any); newNegativeRule = ''" class="btn btn-secondary text-xs">Add</button>
        </div>
      </div>
    </section>

    <!-- Job Preferences -->
    <section class="card mb-4">
      <h2 class="text-sm font-semibold text-gray-800 mb-3">Job Preferences</h2>

      <div class="mb-3">
        <label class="label">Interested Technologies</label>
        <div class="flex flex-wrap gap-1 mb-2">
          <span
            v-for="(tech, i) in settings.interestedTechnologies"
            :key="i"
            class="chip chip-green cursor-pointer"
            @click="removeTag(settings.interestedTechnologies, i)"
            title="Click to remove"
          >
            {{ tech }} ×
          </span>
        </div>
        <div class="flex gap-2">
          <input
            v-model="newInterestedTech"
            class="input flex-1"
            placeholder="Add technology..."
            @keydown.enter="addTag(settings.interestedTechnologies, newInterestedTech, newInterestedTech as any); newInterestedTech = ''"
          />
          <button @click="addTag(settings.interestedTechnologies, newInterestedTech, newInterestedTech as any); newInterestedTech = ''" class="btn btn-secondary text-xs">Add</button>
        </div>
      </div>

      <div class="mb-3">
        <label class="label">Disliked Technologies</label>
        <div class="flex flex-wrap gap-1 mb-2">
          <span
            v-for="(tech, i) in settings.dislikedTechnologies"
            :key="i"
            class="chip chip-red cursor-pointer"
            @click="removeTag(settings.dislikedTechnologies, i)"
            title="Click to remove"
          >
            {{ tech }} ×
          </span>
        </div>
        <div class="flex gap-2">
          <input
            v-model="newDislikedTech"
            class="input flex-1"
            placeholder="Add technology..."
            @keydown.enter="addTag(settings.dislikedTechnologies, newDislikedTech, newDislikedTech as any); newDislikedTech = ''"
          />
          <button @click="addTag(settings.dislikedTechnologies, newDislikedTech, newDislikedTech as any); newDislikedTech = ''" class="btn btn-secondary text-xs">Add</button>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div>
          <label class="label">Min Hourly Rate ($)</label>
          <input v-model.number="settings.minHourlyRate" type="number" min="0" class="input" />
        </div>
        <div>
          <label class="label">Min Fixed Budget ($)</label>
          <input v-model.number="settings.minFixedBudget" type="number" min="0" class="input" />
        </div>
        <div>
          <label class="label">Max Apply Budget ($)</label>
          <input v-model.number="settings.maxApplyBudget" type="number" min="0" class="input" />
        </div>
        <div>
          <label class="label">Max Apply Effort (1-10)</label>
          <input v-model.number="settings.maxApplyEffort" type="number" min="1" max="10" class="input" />
        </div>
      </div>
    </section>

    <!-- Scan Settings -->
    <section class="card mb-4">
      <h2 class="text-sm font-semibold text-gray-800 mb-3">Scan Settings</h2>

      <div class="mb-3">
        <label class="label">Indeed Search URL</label>
        <input
          v-model="settings.indeedSearchUrl"
          type="url"
          class="input"
          placeholder="https://www.indeed.com/jobs?q=..."
        />
      </div>

      <div class="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label class="label">Scan Interval (minutes)</label>
          <input v-model.number="settings.scanIntervalMinutes" type="number" min="5" class="input" />
        </div>
        <div>
          <label class="label">Max Job Age (days)</label>
          <input v-model.number="settings.maxJobAgeDays" type="number" min="1" class="input" />
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <label class="flex items-center gap-2 text-sm">
          <input v-model="settings.autoScroll" type="checkbox" class="rounded" />
          Auto-scroll to load more results
        </label>
        <label class="flex items-center gap-2 text-sm">
          <input v-model="settings.autoOpenTab" type="checkbox" class="rounded" />
          Auto-open Indeed tab for scanning
        </label>
        <label class="flex items-center gap-2 text-sm">
          <input v-model="settings.aiAutoProcess" type="checkbox" class="rounded" />
          Auto-process new jobs with AI
        </label>
      </div>
    </section>

    <!-- Save indicator -->
    <div class="text-center text-xs text-gray-400">
      {{ saving ? 'Saving...' : 'Auto-saves on change' }}
    </div>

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
