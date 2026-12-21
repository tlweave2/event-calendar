import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { FLYER_SCANS_PER_MONTH, hasFeature } from "@/lib/plans";
import { LIMITS, consumeRateLimits, getClientIp } from "@/lib/spam-guard";
import type { Prisma } from "@generated/prisma/client";
import { flyerPrompt, normalizeTimes } from "@/lib/flyer-extraction";

const MODEL = "claude-sonnet-5-5";

export async function POST(req: NextRequest) {
  const { image, mediaType, tenantSlug, source } = (await req.json()) as {
    image?: string;
    mediaType?: string;
    tenantSlug?: string;
    source?: string;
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
    console.error("[flyer-extraction] ANTHROPIC_API_KEY is not configured");
    return NextResponse.json({ error: "AI flyer scanning isn't configured right now." });
  }

  const started = Date.now();
  // Records the scan so its fields can later be compared with the published
  // event; returns the record's id, or undefined if it couldn't be saved.
  const record = async (
    fields: Record<string, unknown> | null,
    error: string | null,
    usage?: { input_tokens?: number; output_tokens?: number },
  ): Promise<string | undefined> => {
    try {
      const row = await prisma.flyerExtraction.create({
        data: {
          tenantId: tenant.id,
          source: source === "import" ? "import" : "submit",
          model: MODEL,
          fields: (fields ?? undefined) as Prisma.InputJsonValue | undefined,
          error,
          imageBytes: Math.floor((image.length * 3) / 4),
          inputTokens: usage?.input_tokens ?? null,
          outputTokens: usage?.output_tokens ?? null,
          latencyMs: Date.now() - started,
        },
        select: { id: true },
      });
      return row.id;
    } catch (err) {
      console.error("[flyer-extraction] record failed:", err);
      return undefined;
    }
  };

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      // Sonnet 5.5 thinks adaptively by default; low effort keeps this simple
      // extraction fast. Thinking tokens count against max_tokens, so a long
      // flyer or a lot of thinking can otherwise leave no room for the answer.
      max_tokens: 8000,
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
              text: flyerPrompt(new Date().getFullYear()),
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    await record(null, `http_${response.status}`);
    return NextResponse.json({ error: "Couldn't read this flyer." });
  }

  const data = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    stop_reason?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  // The response may lead with a thinking block, so find the text block. If
  // there isn't one, the model never got to an answer (e.g. it ran out of
  // max_tokens while thinking) - that's a failure, not an empty-but-valid scan.
  const textBlock = data.content?.find((b) => b.type === "text")?.text;
  if (!textBlock) {
    await record(null, `no_text_block:${data.stop_reason ?? "unknown"}`, data.usage);
    return NextResponse.json({ error: "Couldn't read this flyer." });
  }

  try {
    const clean = textBlock.replace(/```json|```/g, "").trim();
    const fields = normalizeTimes(JSON.parse(clean));
    const extractionId = await record(fields, null, data.usage);
    return NextResponse.json({ ...fields, extractionId });
  } catch {
    await record(null, `unparseable_response:${data.stop_reason ?? "unknown"}`, data.usage);
    return NextResponse.json({ error: "Couldn't read this flyer." });
  }
}
