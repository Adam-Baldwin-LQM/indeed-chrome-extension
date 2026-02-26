import { storage } from 'wxt/utils/storage';
import { v4 as uuidv4 } from 'uuid';
import type {
    Job,
    Settings,
    ScanStatus,
    ScrapedJobData,
} from '@/types';
import { DEFAULT_SETTINGS } from '@/types';

/* ── Storage items ───────────────────────────────────────── */

export const jobsStorage = storage.defineItem<Job[]>('local:jobs', {
    fallback: [],
    version: 1,
});

export const settingsStorage = storage.defineItem<Settings>('local:settings', {
    fallback: DEFAULT_SETTINGS,
    version: 1,
});

export const lastScanAtStorage = storage.defineItem<number>('local:lastScanAt', {
    fallback: 0,
    version: 1,
});

export const scanStatusStorage = storage.defineItem<ScanStatus>('local:scanStatus', {
    fallback: 'idle',
    version: 1,
});

export const scanErrorStorage = storage.defineItem<string>('local:scanError', {
    fallback: '',
    version: 1,
});

/* ── Helpers ─────────────────────────────────────────────── */

export async function getSettings(): Promise<Settings> {
    return settingsStorage.getValue();
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const current = await getSettings();
    const updated = { ...current, ...patch };
    await settingsStorage.setValue(updated);
    return updated;
}

export async function getAllJobs(): Promise<Job[]> {
    return jobsStorage.getValue();
}

export async function getJob(jobId: string): Promise<Job | undefined> {
    const jobs = await getAllJobs();
    return jobs.find((j) => j.id === jobId);
}

export async function updateJob(
    jobId: string,
    patch: Partial<Job>,
): Promise<Job | undefined> {
    const jobs = await getAllJobs();
    const idx = jobs.findIndex((j) => j.id === jobId);
    if (idx === -1) return undefined;
    jobs[idx] = { ...jobs[idx], ...patch };
    await jobsStorage.setValue(jobs);
    return jobs[idx];
}

/**
 * Upsert scraped jobs. Deduplicates by job `id`.
 * Returns the list of truly new jobs (not previously stored).
 */
export async function upsertJobs(incoming: ScrapedJobData[]): Promise<Job[]> {
    const existing = await getAllJobs();
    const existingMap = new Map(existing.map((j) => [j.id, j]));
    const newJobs: Job[] = [];

    for (const raw of incoming) {
        if (existingMap.has(raw.id)) continue;

        const job: Job = {
            ...raw,
            salaryMin: null,
            salaryMax: null,
            skills: [],
            status: 'new',
            applicationStatus: 'not_applied',
            aiApproved: null,
            aiReasoning: '',
            aiDraft: '',
            userDraft: '',
            applicationInstructions: '',
            postedDate: '',
            scrapedAt: Date.now(),
            appliedAt: null,
            applyNotes: '',
            submitResult: '',
            internalId: uuidv4(),
            metadata: {},
        };
        existingMap.set(job.id, job);
        newJobs.push(job);
    }

    await jobsStorage.setValue(Array.from(existingMap.values()));
    return newJobs;
}

/**
 * Remove jobs older than `maxDays` that haven't been applied/approved.
 */
export async function pruneOldJobs(maxDays: number): Promise<void> {
    const cutoff = Date.now() - maxDays * 24 * 60 * 60 * 1000;
    const jobs = await getAllJobs();
    const kept = jobs.filter(
        (j) =>
            j.scrapedAt >= cutoff ||
            j.status === 'applied' ||
            j.status === 'approved' ||
            j.status === 'in_progress',
    );
    await jobsStorage.setValue(kept);
}
