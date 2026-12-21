import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Sends a short link (/c/<slug>, /c/<slug>/submit) on to the full calendar
 * page. Temporary redirects, so where they lead can change later without
 * browsers having cached the old target. Query strings are passed along.
 */
export async function redirectShortLink(
  req: Request,
  rawSlug: string,
  page: "calendar" | "submit",
): Promise<Response> {
  const slug = rawSlug.toLowerCase();
  const tenant = await prisma.tenant.findUnique({ where: { slug }, select: { slug: true } });
  if (!tenant) {
    return new NextResponse("Calendar not found", { status: 404 });
  }
  const url = new URL(req.url);
  const target = new URL(`/embed/${tenant.slug}/${page}`, url);
  target.search = url.search;
  return NextResponse.redirect(target, 307);
}
