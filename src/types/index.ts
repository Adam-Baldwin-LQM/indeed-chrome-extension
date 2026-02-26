/* ── Enums / Literals ─────────────────────────────────────── */

export type JobApplyType = 'indeed_apply' | 'external';

export type JobStatus =
    | 'new'
    | 'filtering'
    | 'approved'
    | 'rejected'
    | 'in_progress'
    | 'applied'
    | 'dismissed';

export type ApplicationStatus =
    | 'not_applied'
    | 'in_progress'
    | 'applied'
    | 'failed';

export type ScanStatus = 'idle' | 'scanning' | 'processing' | 'error';

export type OpenAiModel =
    | 'gpt-4o'
    | 'gpt-4o-mini'
    | 'gpt-4-turbo'
    | 'o3-mini';

/* ── Domain Models ───────────────────────────────────────── */

export interface Job {
    id: string;                 // hash of URL / Indeed job key
    url: string;
    title: string;
    company: string;
    location: string;
    salaryMin: number | null;
    salaryMax: number | null;
    salaryText: string;
    jobType: string;            // full-time, part-time, contract, etc.
    postedDate: string;         // ISO string or raw text
    postedRaw: string;          // "3 days ago", "Just posted", etc.
    descriptionSnippet: string;
    descriptionFull: string;
    skills: string[];
    applyType: JobApplyType;
    applyUrl: string;
    status: JobStatus;
    applicationStatus: ApplicationStatus;
    aiApproved: boolean | null;
    aiReasoning: string;
    aiDraft: string;
    userDraft: string;
    applicationInstructions: string;
    scrapedAt: number;          // epoch ms
    appliedAt: number | null;
    applyNotes: string;
    submitResult: string;
    internalId: string;         // UUID for future server sync
    metadata: Record<string, unknown>;
}

export interface Settings {
    interestedTechnologies: string[];
    dislikedTechnologies: string[];
    minHourlyRate: number;
    minFixedBudget: number;
    maxApplyBudget: number;
    maxApplyEffort: number;
    openAiApiKey: string;
    openAiModel: OpenAiModel;
    customPromptInstructions: string;
    negativeStyleRules: string[];
    indeedSearchUrl: string;
    scanIntervalMinutes: number;
    maxJobAgeDays: number;
    autoScroll: boolean;
    autoOpenTab: boolean;
    aiAutoProcess: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
    interestedTechnologies: [],
    dislikedTechnologies: [],
    minHourlyRate: 0,
    minFixedBudget: 0,
    maxApplyBudget: 0,
    maxApplyEffort: 5,
    openAiApiKey: '',
    openAiModel: 'gpt-4o-mini',
    customPromptInstructions: '',
    negativeStyleRules: [],
    indeedSearchUrl: 'https://www.indeed.com/jobs?q=software+developer',
    scanIntervalMinutes: 30,
    maxJobAgeDays: 3,
    autoScroll: true,
    autoOpenTab: false,
    aiAutoProcess: true,
};

/* ── Scraped raw data (before AI enrichment) ─────────────── */

export interface ScrapedJobData {
    id: string;
    url: string;
    title: string;
    company: string;
    location: string;
    salaryText: string;
    jobType: string;
    postedRaw: string;
    descriptionSnippet: string;
    descriptionFull: string;
    applyType: JobApplyType;
    applyUrl: string;
}

/* ── AI ──────────────────────────────────────────────────── */

export interface AiEvaluationResponse {
    approved: boolean;
    reasoning: string;
    coverLetter: string;
    applicationInstructions: string;
    fitScore: number;
}

export interface ApplicationFillData {
    coverLetter: string;
    compensation?: string;
    notes?: string;
}

/* ── Messaging ───────────────────────────────────────────── */

export type ExtensionMessage =
    | { type: 'START_SCRAPE' }
    | { type: 'SCRAPE_RESULT'; jobs: ScrapedJobData[] }
    | { type: 'SCRAPE_ERROR'; error: string }
    | { type: 'FILL_APPLICATION'; data: ApplicationFillData }
    | { type: 'FILL_RESULT'; success: boolean; error?: string }
    | { type: 'OPEN_JOB_DETAIL'; jobId: string }
    | { type: 'TRIGGER_SCAN' }
    | { type: 'RESEND_TO_AI'; jobId: string; instructions: string }
    | { type: 'RESEND_AI_RESULT'; jobId: string; success: boolean; error?: string }
    | { type: 'GET_SCAN_STATUS' }
    | { type: 'SCAN_STATUS'; status: ScanStatus; lastScanAt: number };
