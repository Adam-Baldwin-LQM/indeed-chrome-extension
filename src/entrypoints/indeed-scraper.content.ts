import type { ExtensionMessage, ScrapedJobData, JobApplyType, ApplicationFillData } from '@/types';

/* ── Selectors (with fallbacks for DOM changes) ──────────── */

const SELECTORS = {
    jobCards: [
        '.job_seen_beacon',
        '.resultContent',
        '.cardOutline',
        '[data-jk]',
        '.tapItem',
    ],
    container: [
        '#mosaic-jobResults',
        '.jobsearch-ResultsList',
        '#resultsCol',
    ],
    title: [
        'h2.jobTitle a',
        '.jobTitle a',
        'h2.jobTitle span',
        'a[data-jk]',
    ],
    company: [
        '[data-testid="company-name"]',
        '.companyName',
        '.company_location .companyName',
        'span.css-1h7lukg',
    ],
    location: [
        '[data-testid="text-location"]',
        '.companyLocation',
        '.company_location .companyLocation',
    ],
    salary: [
        '.salary-snippet-container .attribute_snippet',
        '.salaryText',
        '.metadata .salary-snippet-container',
        '.metadata .attribute_snippet',
        '[data-testid="attribute_snippet_testid"]',
    ],
    posted: [
        '.date',
        '.myJobsStateDate',
        'span.css-qvloho',
    ],
    snippet: [
        '.job-snippet',
        '[id^="jobDescriptionText"]',
        '.jobsearch-JobComponent-description',
    ],
    indeedApply: [
        '.indeed-apply-button',
        '.iaLabel',
        '.indeed-apply-widget',
        'span.ialbl',
    ],
    // For full description in job detail pane
    fullDescription: [
        '#jobDescriptionText',
        '.jobsearch-JobComponent-description',
        '.jobsearch-jobDescriptionText',
    ],
} as const;

/* ── Utility: query with fallback selectors ──────────────── */

function q(parent: Element | Document, selectors: readonly string[]): Element | null {
    for (const sel of selectors) {
        const el = parent.querySelector(sel);
        if (el) return el;
    }
    return null;
}

function qAll(parent: Element | Document, selectors: readonly string[]): Element[] {
    for (const sel of selectors) {
        const els = parent.querySelectorAll(sel);
        if (els.length > 0) return Array.from(els);
    }
    return [];
}

function waitForElement(selectors: readonly string[], timeout = 10000): Promise<Element | null> {
    return new Promise((resolve) => {
        // Check immediately
        const found = q(document, selectors);
        if (found) return resolve(found);

        const observer = new MutationObserver(() => {
            const el = q(document, selectors);
            if (el) {
                observer.disconnect();
                resolve(el);
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });

        setTimeout(() => {
            observer.disconnect();
            resolve(null);
        }, timeout);
    });
}

/* ── Scraping ────────────────────────────────────────────── */

function extractJobId(url: string): string {
    try {
        const u = new URL(url, window.location.origin);
        return u.searchParams.get('jk') || u.pathname.split('/').pop() || hashString(url);
    } catch {
        return hashString(url);
    }
}

function hashString(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash |= 0;
    }
    return 'h' + Math.abs(hash).toString(36);
}

function parseJobCard(card: Element): ScrapedJobData | null {
    const titleEl = q(card, SELECTORS.title);
    const title = titleEl?.textContent?.trim() || '';
    if (!title) return null;

    // URL
    let url = '';
    const linkEl = card.querySelector('a[href*="/viewjob"], a[href*="/rc/clk"], a[data-jk]');
    if (linkEl) {
        url = (linkEl as HTMLAnchorElement).href;
    } else if (titleEl && (titleEl as HTMLAnchorElement).href) {
        url = (titleEl as HTMLAnchorElement).href;
    }
    // Also check data-jk attribute on card itself
    const jk = card.getAttribute('data-jk') || card.closest('[data-jk]')?.getAttribute('data-jk');

    const id = jk || extractJobId(url);
    if (!id) return null;

    if (!url && jk) {
        url = `https://www.indeed.com/viewjob?jk=${jk}`;
    }

    const company = q(card, SELECTORS.company)?.textContent?.trim() || '';
    const location = q(card, SELECTORS.location)?.textContent?.trim() || '';
    const salaryText = q(card, SELECTORS.salary)?.textContent?.trim() || '';
    const postedRaw = q(card, SELECTORS.posted)?.textContent?.trim() || '';
    const descriptionSnippet = q(card, SELECTORS.snippet)?.textContent?.trim() || '';

    // Try to get full description from detail pane if visible
    const descriptionFull = q(document, SELECTORS.fullDescription)?.textContent?.trim() || '';

    // Apply type detection
    const hasIndeedApply = SELECTORS.indeedApply.some(
        (sel) => card.querySelector(sel) !== null,
    );
    const applyType: JobApplyType = hasIndeedApply ? 'indeed_apply' : 'external';

    // Job type from metadata
    let jobType = '';
    const metadataEls = card.querySelectorAll('.metadata .attribute_snippet, .metadataContainer .metadata div');
    metadataEls.forEach((el) => {
        const text = el.textContent?.toLowerCase() || '';
        if (/full.?time|part.?time|contract|temporary|internship/.test(text)) {
            jobType = el.textContent?.trim() || '';
        }
    });

    return {
        id,
        url,
        title,
        company,
        location,
        salaryText,
        jobType,
        postedRaw,
        descriptionSnippet,
        descriptionFull,
        applyType,
        applyUrl: url,
    };
}

async function autoScroll(maxScrolls = 10): Promise<void> {
    for (let i = 0; i < maxScrolls; i++) {
        window.scrollTo(0, document.body.scrollHeight);
        await new Promise((r) => setTimeout(r, 1500));

        // Check if new content loaded  
        const loadMore = document.querySelector('a[data-testid="pagination-page-next"], .pagination a');
        if (!loadMore) break;
    }
}

async function scrapeJobListings(): Promise<ScrapedJobData[]> {
    // Wait for job cards container
    const container = await waitForElement(SELECTORS.container);
    if (!container) {
        console.warn('[Scraper] Job container not found');
        return [];
    }

    // Auto-scroll to load more results
    await autoScroll(5);

    // Parse all visible cards
    const cards = qAll(document, SELECTORS.jobCards);
    console.log(`[Scraper] Found ${cards.length} job cards`);

    const jobs: ScrapedJobData[] = [];
    const seen = new Set<string>();

    for (const card of cards) {
        const job = parseJobCard(card);
        if (job && !seen.has(job.id)) {
            seen.add(job.id);
            jobs.push(job);
        }
    }

    console.log(`[Scraper] Parsed ${jobs.length} unique jobs`);
    return jobs;
}

/* ── Form filler ─────────────────────────────────────────── */

function setReactInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
    const nativeInputValueSetter =
        Object.getOwnPropertyDescriptor(
            el instanceof HTMLTextAreaElement
                ? window.HTMLTextAreaElement.prototype
                : window.HTMLInputElement.prototype,
            'value',
        )?.set;

    if (nativeInputValueSetter) {
        nativeInputValueSetter.call(el, value);
    } else {
        el.value = value;
    }

    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
}

async function fillApplicationForm(data: ApplicationFillData): Promise<{ success: boolean; error?: string }> {
    try {
        // Wait for Indeed Apply modal/iframe
        const modal = await waitForElement([
            '.indeed-apply-widget',
            '.ia-BasePage',
            '#ia-container',
            '.ia-SmartApply',
            'iframe[title*="apply"]',
        ], 10000);

        if (!modal) {
            return { success: false, error: 'Apply form not found. This may be an external application.' };
        }

        // Try to find and fill cover letter / message fields
        const textAreas = document.querySelectorAll<HTMLTextAreaElement>(
            'textarea[name*="coverletter"], textarea[name*="message"], textarea[aria-label*="cover"], textarea[id*="cover"], textarea[id*="message"], textarea.ia-SmartApply-textarea'
        );

        let filled = false;
        textAreas.forEach((ta) => {
            setReactInputValue(ta, data.coverLetter);
            filled = true;
        });

        // Also try generic textareas in the apply modal context
        if (!filled) {
            const modalTextAreas = modal.querySelectorAll<HTMLTextAreaElement>('textarea');
            if (modalTextAreas.length > 0) {
                setReactInputValue(modalTextAreas[0], data.coverLetter);
                filled = true;
            }
        }

        // Fill compensation if available
        if (data.compensation) {
            const compInputs = document.querySelectorAll<HTMLInputElement>(
                'input[name*="salary"], input[name*="compensation"], input[name*="rate"], input[aria-label*="salary"]'
            );
            compInputs.forEach((input) => {
                setReactInputValue(input, data.compensation!);
            });
        }

        // Watch for multi-step transitions and re-fill
        setupStepObserver(data);

        return { success: filled, error: filled ? undefined : 'No fillable fields detected' };
    } catch (err: any) {
        return { success: false, error: String(err?.message ?? err) };
    }
}

function setupStepObserver(data: ApplicationFillData) {
    const observer = new MutationObserver(() => {
        // On DOM changes in the apply flow, try to fill new fields
        const newTextAreas = document.querySelectorAll<HTMLTextAreaElement>(
            'textarea[name*="coverletter"], textarea[name*="message"], textarea:not([data-filled])'
        );
        newTextAreas.forEach((ta) => {
            if (!ta.getAttribute('data-filled') && !ta.value) {
                setReactInputValue(ta, data.coverLetter);
                ta.setAttribute('data-filled', 'true');
            }
        });
    });

    const target = document.querySelector('.indeed-apply-widget, .ia-BasePage, #ia-container, body');
    if (target) {
        observer.observe(target, { childList: true, subtree: true });
        // Auto-disconnect after 2 minutes
        setTimeout(() => observer.disconnect(), 120000);
    }
}

/* ── Content script entry ────────────────────────────────── */

export default defineContentScript({
    matches: ['*://*.indeed.com/*'],
    runAt: 'document_idle',
    main() {
        console.log('[Indeed Assistant] Content script loaded on:', window.location.href);

        chrome.runtime.onMessage.addListener(
            (msg: ExtensionMessage, _sender, sendResponse) => {
                switch (msg.type) {
                    case 'START_SCRAPE':
                        scrapeJobListings()
                            .then((jobs) => {
                                // Send results to background
                                chrome.runtime.sendMessage({
                                    type: 'SCRAPE_RESULT',
                                    jobs,
                                } as ExtensionMessage);
                                sendResponse({ jobs });
                            })
                            .catch((err) => {
                                chrome.runtime.sendMessage({
                                    type: 'SCRAPE_ERROR',
                                    error: String(err),
                                } as ExtensionMessage);
                                sendResponse({ error: String(err) });
                            });
                        return true; // async

                    case 'FILL_APPLICATION':
                        fillApplicationForm(msg.data)
                            .then((result) => {
                                sendResponse(result);
                            });
                        return true;
                }
            },
        );
    },
});
