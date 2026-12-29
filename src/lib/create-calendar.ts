// Not a "use server" file on purpose: callers must verify the email first, so
// this can't be reachable from the browser.
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/slugify";
import { validTimeZone } from "@/lib/event-time";

export async function createCalendar(input: {
  orgName: string;
  email: string;
  timezone?: string;
  hashedPassword?: string;
}) {
  const baseSlug = slugify(input.orgName) || "calendar";
  let slug = baseSlug;
  let attempt = 0;

  while (await prisma.tenant.findUnique({ where: { slug } })) {
    attempt++;
    slug = `${baseSlug}-${attempt}`;
  }

  return prisma.tenant.create({
    data: {
      slug,
      name: input.orgName,
      plan: "FREE",
      timezone: validTimeZone(input.timezone) ?? "America/New_York",
      categories: {
        create: [
          { name: "Arts & Culture", sortOrder: 0, color: "#7c3aed" },
          { name: "Community", sortOrder: 1, color: "#16a34a" },
          { name: "Music", sortOrder: 2, color: "#db2777" },
          { name: "Sports", sortOrder: 3, color: "#ea580c" },
          { name: "Food & Drink", sortOrder: 4, color: "#ca8a04" },
        ],
      },
      users: {
        create: {
          email: input.email.toLowerCase(),
          role: "OWNER",
          password: input.hashedPassword,
        },
      },
    },
  });
}
