import { notFound } from "next/navigation";
import { getTenantBySlug } from "@/lib/tenant";
import { getEventById } from "@/lib/prisma-tenant";
import { safeFetch } from "@/lib/safe-fetch";
import { flyerFilename } from "@/lib/flyer-download";

/**
 * Sends a published event's flyer as a file download. Images live on another
 * domain, where a browser ignores a link's download attribute, so the image
 * is passed through here with an attachment header.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string; id: string }> }
) {
  const { slug, id } = await params;
  const tenant = await getTenantBySlug(slug);
  if (!tenant) return notFound();

  const event = await getEventById(tenant.id, id);
  if (!event || event.status !== "APPROVED" || !event.imageUrl) return notFound();

  let image: Response;
  try {
    image = await safeFetch(event.imageUrl);
  } catch {
    return notFound();
  }
  if (!image.ok || !image.body) return notFound();

  const type = image.headers.get("content-type")?.split(";")[0] ?? "application/octet-stream";
  if (!type.startsWith("image/")) return notFound();
  const filename = flyerFilename(event.title, type);

  return new Response(image.body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
