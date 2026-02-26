import { evaluateJob, refineJobDraft } from '@/utils/openai';
import {
    jobsStorage,
    getSettings,
    upsertJobs,
    pruneOldJobs,
    updateJob,
    getJob,
    scanStatusStorage,
    lastScanAtStorage,
    scanErrorStorage,
    getAllJobs,
} from '@/utils/storage';
import type { ExtensionMessage, ScrapedJobData, Job } from '@/types';

const ALARM_NAME = 'indeed-scan';

export default defineBackground(() => {
    /* ── Alarm setup ─────────────────────────────────────────── */

    async function ensureAlarm() {
        const settings = await getSettings();
        const existing = await chrome.alarms.get(ALARM_NAME);
        if (!existing) {
            chrome.alarms.create(ALARM_NAME, {
                periodInMinutes: settings.scanIntervalMinutes || 30,
            });
            console.log('[BG] Alarm created:', settings.scanIntervalMinutes, 'min');
        }
    }

    chrome.runtime.onInstalled.addListener(() => {
        ensureAlarm();
        console.log('[BG] Extension installed/updated');
    });

    chrome.runtime.onStartup.addListener(() => {
        ensureAlarm();
        console.log('[BG] Browser started');
    });

    chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === ALARM_NAME) {
            runScanPipeline();
        }
    });

    /* ── Side-panel behaviour ────────────────────────────────── */

    // Open side panel when user clicks the action icon
    chrome.sidePanel
        ?.setPanelBehavior?.({ openPanelOnActionClick: true })
        .catch(console.error);

    /* ── Message bus ─────────────────────────────────────────── */

    chrome.runtime.onMessage.addListener(
        (msg: ExtensionMessage, _sender, sendResponse) => {
            switch (msg.type) {
                case 'TRIGGER_SCAN':
                    runScanPipeline().then(() => sendResponse({ ok: true }));
                    return true; // async

                case 'SCRAPE_RESULT':
                    handleScrapeResult(msg.jobs).then(() => sendResponse({ ok: true }));
                    return true;

                case 'SCRAPE_ERROR':
                    scanErrorStorage.setValue(msg.error);
                    scanStatusStorage.setValue('error');
                    console.error('[BG] Scrape error:', msg.error);
                    sendResponse({ ok: false });
                    break;

                case 'RESEND_TO_AI':
                    handleResendToAi(msg.jobId, msg.instructions)
                        .then(() => sendResponse({ ok: true }))
                        .catch((e) => sendResponse({ ok: false, error: String(e) }));
                    return true;

                case 'GET_SCAN_STATUS':
                    Promise.all([scanStatusStorage.getValue(), lastScanAtStorage.getValue()])
                        .then(([status, lastScanAt]) => sendResponse({ status, lastScanAt }));
                    return true;

                case 'OPEN_JOB_DETAIL':
                    chrome.tabs.create({
                        url: chrome.runtime.getURL(`/job-detail.html?jobId=${msg.jobId}`),
                    });
                    break;
            }
        },
    );

    /* ── Scan pipeline ───────────────────────────────────────── */

    async function runScanPipeline() {
        console.log('[BG] Scan pipeline started');
        const settings = await getSettings();

        try {
            await scanStatusStorage.setValue('scanning');
            await scanErrorStorage.setValue('');

            // Prune old jobs first
            await pruneOldJobs(settings.maxJobAgeDays);

            // Find or create an Indeed tab
            const tab = await getOrCreateIndeedTab(settings.indeedSearchUrl);
            if (!tab?.id) throw new Error('Could not open Indeed tab');

            // Wait a moment for page load
            await sleep(3000);

            // Ask content script to scrape
            const response = await chrome.tabs.sendMessage(tab.id, {
                type: 'START_SCRAPE',
            } as ExtensionMessage);

            // If scrape was handled synchronously via sendResponse,
            // it returns the jobs directly — otherwise they come via SCRAPE_RESULT
            if (response?.jobs) {
                await handleScrapeResult(response.jobs);
            }
        } catch (err: any) {
            console.error('[BG] Scan pipeline error:', err);
            await scanErrorStorage.setValue(String(err?.message ?? err));
            await scanStatusStorage.setValue('error');
        }
    }

    async function getOrCreateIndeedTab(searchUrl: string): Promise<chrome.tabs.Tab> {
        // Try to find existing Indeed tab
        const tabs = await chrome.tabs.query({ url: '*://*.indeed.com/*' });
        if (tabs.length > 0) {
            const tab = tabs[0];
            await chrome.tabs.update(tab.id!, { url: searchUrl, active: false });
            // Wait for load
            await waitForTabLoad(tab.id!);
            return tab;
        }

        // Create new tab
        const tab = await chrome.tabs.create({ url: searchUrl, active: false });
        await waitForTabLoad(tab.id!);
        return tab;
    }

    function waitForTabLoad(tabId: number): Promise<void> {
        return new Promise((resolve) => {
            const listener = (
                id: number,
                info: { status?: string },
            ) => {
                if (id === tabId && info.status === 'complete') {
                    chrome.tabs.onUpdated.removeListener(listener);
                    resolve();
                }
            };
            chrome.tabs.onUpdated.addListener(listener);
            // Safety timeout
            setTimeout(() => {
                chrome.tabs.onUpdated.removeListener(listener);
                resolve();
            }, 15000);
        });
    }

    /* ── Handle scraped results ────────────────────────────── */

    async function handleScrapeResult(scraped: ScrapedJobData[]) {
        console.log(`[BG] Received ${scraped.length} scraped jobs`);
        const settings = await getSettings();

        // Filter by age
        const maxAge = settings.maxJobAgeDays * 24 * 60 * 60 * 1000;
        const filtered = scraped.filter((j) => {
            const age = estimateJobAge(j.postedRaw);
            return age <= maxAge;
        });

        // Upsert
        const newJobs = await upsertJobs(filtered);
        console.log(`[BG] ${newJobs.length} new jobs after dedup`);

        if (newJobs.length === 0) {
            await scanStatusStorage.setValue('idle');
            await lastScanAtStorage.setValue(Date.now());
            return;
        }

        // AI processing
        if (settings.aiAutoProcess && settings.openAiApiKey) {
            await scanStatusStorage.setValue('processing');
            for (const job of newJobs) {
                await processJobWithAi(job, settings);
            }
        }

        await scanStatusStorage.setValue('idle');
        await lastScanAtStorage.setValue(Date.now());
        console.log('[BG] Scan pipeline complete');
    }

    async function processJobWithAi(job: Job, settings: any) {
        try {
            await updateJob(job.id, { status: 'filtering' });
            const result = await evaluateJob(job, settings);

            await updateJob(job.id, {
                status: result.approved ? 'approved' : 'rejected',
                aiApproved: result.approved,
                aiReasoning: result.reasoning,
                aiDraft: result.coverLetter,
                applicationInstructions: result.applicationInstructions,
            });
            console.log(`[BG] Job ${job.id}: ${result.approved ? 'APPROVED' : 'REJECTED'}`);
        } catch (err) {
            console.error(`[BG] AI error for job ${job.id}:`, err);
            await updateJob(job.id, { status: 'new' }); // reset so it can be retried
        }
    }

    /* ── Resend to AI ──────────────────────────────────────── */

    async function handleResendToAi(jobId: string, instructions: string) {
        const job = await getJob(jobId);
        if (!job) throw new Error('Job not found');
        const settings = await getSettings();

        const result = await refineJobDraft(job, settings, instructions);
        await updateJob(jobId, {
            aiDraft: result.coverLetter,
            aiReasoning: result.reasoning,
            applicationInstructions: result.applicationInstructions,
            aiApproved: result.approved,
            status: result.approved ? 'approved' : 'rejected',
        });
    }

    /* ── Utilities ─────────────────────────────────────────── */

    function estimateJobAge(postedRaw: string): number {
        if (!postedRaw) return 0;
        const lower = postedRaw.toLowerCase();
        if (lower.includes('just posted') || lower.includes('today')) return 0;

        const daysMatch = lower.match(/(\d+)\s*day/);
        if (daysMatch) return parseInt(daysMatch[1]) * 24 * 60 * 60 * 1000;

        const hoursMatch = lower.match(/(\d+)\s*hour/);
        if (hoursMatch) return parseInt(hoursMatch[1]) * 60 * 60 * 1000;

        // If we can't parse, assume it's recent
        return 0;
    }

    function sleep(ms: number) {
        return new Promise((r) => setTimeout(r, ms));
    }
});
