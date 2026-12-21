import { redirectShortLink } from "@/lib/short-link-redirect";

// Short link to a calendar's submit form: /c/<slug>/submit
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return redirectShortLink(req, slug, "submit");
}
