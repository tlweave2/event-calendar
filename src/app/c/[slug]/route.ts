import { redirectShortLink } from "@/lib/short-link-redirect";

// Short link for sharing a calendar (Instagram bio, posts, email): /c/<slug>
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return redirectShortLink(req, slug, "calendar");
}
