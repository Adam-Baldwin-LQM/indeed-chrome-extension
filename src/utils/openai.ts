import OpenAI from 'openai';
import type {
    Job,
    Settings,
    AiEvaluationResponse,
} from '@/types';

/* ── Prompt building ─────────────────────────────────────── */

function buildEvaluationPrompt(job: Job, settings: Settings): string {
    const parts: string[] = [];

    parts.push('You are an expert job-fit evaluator and cover-letter writer.');
    parts.push('Evaluate the following job and decide if it is a good fit for the user.');
    parts.push('');

    parts.push('## User preferences');
    if (settings.interestedTechnologies.length) {
        parts.push(`Interested technologies: ${settings.interestedTechnologies.join(', ')}`);
    }
    if (settings.dislikedTechnologies.length) {
        parts.push(`Disliked technologies: ${settings.dislikedTechnologies.join(', ')}`);
    }
    if (settings.minHourlyRate > 0) {
        parts.push(`Minimum hourly rate: $${settings.minHourlyRate}`);
    }
    if (settings.minFixedBudget > 0) {
        parts.push(`Minimum fixed/project budget: $${settings.minFixedBudget}`);
    }
    parts.push('');

    if (settings.customPromptInstructions) {
        parts.push('## Custom instructions from user');
        parts.push(settings.customPromptInstructions);
        parts.push('');
    }

    if (settings.negativeStyleRules.length) {
        parts.push('## Style rules (MUST follow)');
        settings.negativeStyleRules.forEach((r) => parts.push(`- ${r}`));
        parts.push('');
    }

    parts.push('## Job details');
    parts.push(`Title: ${job.title}`);
    parts.push(`Company: ${job.company}`);
    parts.push(`Location: ${job.location}`);
    parts.push(`Salary: ${job.salaryText || 'Not listed'}`);
    parts.push(`Type: ${job.jobType || 'Not specified'}`);
    parts.push(`Posted: ${job.postedRaw || job.postedDate || 'Unknown'}`);
    parts.push(`Apply method: ${job.applyType}`);
    parts.push('');
    parts.push('### Description');
    parts.push(job.descriptionFull || job.descriptionSnippet || '(no description)');
    parts.push('');

    parts.push('## IMPORTANT');
    parts.push('If the job posting contains special application instructions (e.g. "mention code FOOBAR", "start your letter with XYZ", "include your portfolio link"), you MUST extract them into the applicationInstructions field and follow them in the cover letter.');
    parts.push('');

    parts.push('## Output format');
    parts.push('Respond ONLY with a JSON object matching this schema:');
    parts.push('```json');
    parts.push('{');
    parts.push('  "approved": true | false,');
    parts.push('  "reasoning": "1-3 sentence explanation",');
    parts.push('  "coverLetter": "full cover letter draft (only if approved, otherwise empty string)",');
    parts.push('  "applicationInstructions": "extracted special instructions, or empty string",');
    parts.push('  "fitScore": 0-100');
    parts.push('}');
    parts.push('```');

    return parts.join('\n');
}

function buildRefinePrompt(
    job: Job,
    settings: Settings,
    userInstructions: string,
): string {
    const parts: string[] = [];
    parts.push('You are rewriting a cover letter draft per user instructions.');
    parts.push('');
    parts.push('## Current draft');
    parts.push(job.userDraft || job.aiDraft);
    parts.push('');
    parts.push('## Job title');
    parts.push(job.title);
    parts.push('## Company');
    parts.push(job.company);
    parts.push('');

    if (settings.negativeStyleRules.length) {
        parts.push('## Style rules (MUST follow)');
        settings.negativeStyleRules.forEach((r) => parts.push(`- ${r}`));
        parts.push('');
    }

    if (settings.customPromptInstructions) {
        parts.push('## General style instructions');
        parts.push(settings.customPromptInstructions);
        parts.push('');
    }

    parts.push('## User rewrite instructions');
    parts.push(userInstructions);
    parts.push('');

    parts.push('## Output format');
    parts.push('Respond ONLY with a JSON object:');
    parts.push('```json');
    parts.push('{');
    parts.push('  "approved": true,');
    parts.push('  "reasoning": "revised per user request",');
    parts.push('  "coverLetter": "the rewritten cover letter",');
    parts.push('  "applicationInstructions": "extracted special instructions, or empty string",');
    parts.push('  "fitScore": 0-100');
    parts.push('}');
    parts.push('```');

    return parts.join('\n');
}

/* ── API call ────────────────────────────────────────────── */

async function callOpenAI(
    prompt: string,
    settings: Settings,
): Promise<AiEvaluationResponse> {
    if (!settings.openAiApiKey) {
        throw new Error('OpenAI API key is not configured. Go to Settings.');
    }

    const client = new OpenAI({
        apiKey: settings.openAiApiKey,
        dangerouslyAllowBrowser: true,
    });

    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const completion = await client.chat.completions.create({
                model: settings.openAiModel,
                temperature: 0.4,
                max_tokens: 2048,
                messages: [{ role: 'user', content: prompt }],
            });

            const raw = completion.choices[0]?.message?.content ?? '';
            return parseAiResponse(raw);
        } catch (err: any) {
            lastError = err;
            if (err?.status === 429) {
                // rate limited — exponential back-off
                await sleep(2 ** attempt * 2000);
                continue;
            }
            throw err;
        }
    }
    throw lastError;
}

function parseAiResponse(raw: string): AiEvaluationResponse {
    // Strip markdown fences if present
    let cleaned = raw.trim();
    if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    }

    try {
        const parsed = JSON.parse(cleaned);
        return {
            approved: Boolean(parsed.approved),
            reasoning: String(parsed.reasoning ?? ''),
            coverLetter: String(parsed.coverLetter ?? ''),
            applicationInstructions: String(parsed.applicationInstructions ?? ''),
            fitScore: Number(parsed.fitScore ?? 0),
        };
    } catch {
        throw new Error(`Failed to parse AI response as JSON: ${raw.slice(0, 200)}`);
    }
}

function sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
}

/* ── Public API ──────────────────────────────────────────── */

export async function evaluateJob(
    job: Job,
    settings: Settings,
): Promise<AiEvaluationResponse> {
    const prompt = buildEvaluationPrompt(job, settings);
    return callOpenAI(prompt, settings);
}

export async function refineJobDraft(
    job: Job,
    settings: Settings,
    userInstructions: string,
): Promise<AiEvaluationResponse> {
    const prompt = buildRefinePrompt(job, settings, userInstructions);
    return callOpenAI(prompt, settings);
}
