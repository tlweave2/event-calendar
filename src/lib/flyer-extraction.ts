// The flyer-reading prompt and output cleanup, shared by the extract-flyer
// route and the offline eval (scripts/flyer-eval.ts) so both test the same thing.

/**
 * USD per million tokens, for estimating scan cost (thinking counts as
 * output). Check https://www.anthropic.com/pricing when models change.
 */
export const MODEL_PRICES: Record<string, { input: number; output: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

/** Estimated cost in USD of one call, or 0 for a model without a price. */
export function scanCost(model: string, inputTokens: number, outputTokens: number): number {
  const price = MODEL_PRICES[model];
  return price ? (inputTokens * price.input + outputTokens * price.output) / 1e6 : 0;
}

/** The instructions sent with each flyer image. year fills in a missing year. */
export function flyerPrompt(year: number): string {
  return `You are helping someone submit a community event to a public calendar. Analyze this event flyer carefully and extract all visible information.

For the description, write 3-4 sentences that would make someone want to attend. Include:
- What specifically happens at the event (activities, entertainment, performers if named)
- Who it is for (families, car enthusiasts, music lovers, etc.)
- Any special details visible on the flyer (food, vendors, contests, prizes, free admission, sponsors)
- The overall vibe/atmosphere

Do NOT just restate the event title. Do NOT use generic filler phrases like "community event" or "enthusiasts and families to enjoy." Be specific to what is actually on this flyer.

Return ONLY a JSON object, no explanation, no markdown:
{
  "title": "event name",
  "description": "specific 3-4 sentence description as described above",
  "startAt": "YYYY-MM-DDTHH:MM",
  "endAt": "YYYY-MM-DDTHH:MM",
  "locationName": "venue name",
  "address": "full street address",
  "cost": "price or Free",
  "ticketUrl": "registration or ticket URL"
}
Dates and times:
- "startAt": use "YYYY-MM-DDTHH:MM" when the flyer shows a start time. If it shows a date but no time, use just "YYYY-MM-DD". Never invent a time.
- "endAt": only when the flyer states an end time ("YYYY-MM-DDTHH:MM"); otherwise "". Never guess an end time or a duration.
- Leave any other field as "" when the flyer doesn't show it.
Use ${year} if no year is shown. Return only valid JSON.`;
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Keeps only well-formed times: a start with a date and time, or a date
 * alone when the flyer gives no time; an end only with a timed start.
 */
export function normalizeTimes(fields: Record<string, unknown>): Record<string, unknown> {
  const out = { ...fields };
  const start = typeof out.startAt === "string" ? out.startAt.trim() : "";
  const end = typeof out.endAt === "string" ? out.endAt.trim() : "";
  out.startAt = DATE_TIME.test(start) || DATE_ONLY.test(start) ? start : "";
  out.endAt = DATE_TIME.test(start) && DATE_TIME.test(end) ? end : "";
  return out;
}
