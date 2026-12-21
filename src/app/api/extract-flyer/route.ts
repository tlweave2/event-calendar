import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { FLYER_SCANS_PER_MONTH, hasFeature } from "@/lib/plans";
import { LIMITS, consumeRateLimits, getClientIp } from "@/lib/spam-guard";

export async function POST(req: NextRequest) {
  const { image, mediaType, tenantSlug } = (await req.json()) as {
    image?: string;
    mediaType?: string;
    tenantSlug?: string;
  };

  if (!image || !mediaType) {
    return NextResponse.json({}, { status: 400 });
  }

  // Every request must be tied to a tenant whose plan includes AI flyer
  // scanning — the signed-in admin's tenant, or the public calendar's slug.
  const session = await auth();
  const tenant = session?.user?.tenantId
    ? await prisma.tenant.findUnique({
        where: { id: session.user.tenantId },
        select: { id: true, plan: true },
      })
    : tenantSlug
      ? await prisma.tenant.findUnique({
          where: { slug: tenantSlug },
          select: { id: true, plan: true },
        })
      : null;

  if (!tenant || !hasFeature(tenant.plan, "aiFlyer")) {
    return NextResponse.json(
      { error: "AI flyer scanning requires a Pro plan." },
      { status: 403 }
    );
  }

  // Each scan costs an API call: cap anonymous use per connection, and every
  // calendar's total per month.
  const checks = [{ rule: LIMITS.flyerScansPerTenant, value: tenant.id }];
  if (!session?.user?.tenantId) {
    checks.push({ rule: LIMITS.flyerScanPerIp, value: await getClientIp() });
  }
  if (!(await consumeRateLimits(checks))) {
    return NextResponse.json(
      {
        error: `This calendar has used its ${FLYER_SCANS_PER_MONTH} flyer scans for the month. You can still fill in the details by hand.`,
      },
      { status: 429 }
    );
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({});
  }

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-5-5",
      // Sonnet 5.5 thinks adaptively by default; low effort keeps this simple
      // extraction fast, and the headroom covers any thinking tokens.
      max_tokens: 4000,
      output_config: { effort: "low" },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: mediaType, data: image },
            },
            {
              type: "text",
              text: `You are helping someone submit a community event to a public calendar. Analyze this event flyer carefully and extract all visible information.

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
Use ${new Date().getFullYear()} if no year is shown. Return only valid JSON.`,
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    return NextResponse.json({});
  }

  const data = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };

  // The response may lead with a thinking block, so find the text block.
  const text = data.content?.find((b) => b.type === "text")?.text ?? "{}";

  try {
    const clean = text.replace(/```json|```/g, "").trim();
    return NextResponse.json(normalizeTimes(JSON.parse(clean)));
  } catch {
    return NextResponse.json({});
  }
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Keeps only well-formed times: a start with a date and time, or a date
 * alone when the flyer gives no time; an end only with a timed start.
 */
function normalizeTimes(fields: Record<string, unknown>): Record<string, unknown> {
  const out = { ...fields };
  const start = typeof out.startAt === "string" ? out.startAt.trim() : "";
  const end = typeof out.endAt === "string" ? out.endAt.trim() : "";
  out.startAt = DATE_TIME.test(start) || DATE_ONLY.test(start) ? start : "";
  out.endAt = DATE_TIME.test(start) && DATE_TIME.test(end) ? end : "";
  return out;
}
