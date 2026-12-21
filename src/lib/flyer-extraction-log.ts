import { prisma } from "@/lib/prisma";

/**
 * Links an AI flyer scan to the event its form created, so the AI's fields can
 * later be compared with the event as published. Best effort: a failure here
 * never blocks saving the event.
 */
export async function linkFlyerExtraction(
  extractionId: string | undefined,
  tenantId: string,
  eventId: string | undefined,
): Promise<void> {
  if (!extractionId || !eventId) return;
  try {
    // Only an unlinked scan of the same calendar can be claimed.
    await prisma.flyerExtraction.updateMany({
      where: { id: extractionId, tenantId, eventId: null },
      data: { eventId },
    });
  } catch (err) {
    console.error("[flyer-extraction] link failed:", err);
  }
}
