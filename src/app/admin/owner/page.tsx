import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { isOwnerEmail } from "@/lib/owner";
import { getOwnerAnalytics } from "@/lib/owner-analytics";

export const metadata = { title: "Owner dashboard" };

const DAY = 24 * 60 * 60 * 1000;

function ago(date: Date | null, now: number): string {
  if (!date) return "never";
  const days = Math.floor((now - date.getTime()) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  return `${Math.floor(days / 30)} months ago`;
}

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "–");
const money = (n: number) => (n < 1 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);

export default async function OwnerDashboardPage() {
  const session = await auth();
  // Anyone who isn't an owner gets the same page as a wrong URL.
  if (!isOwnerEmail(session?.user?.email)) notFound();

  const data = await getOwnerAnalytics();
  const now = data.asOf;
  const { totals } = data;
  const maxSignups = Math.max(1, ...data.signupsByMonth.map((m) => m.count));

  return (
    <div className="max-w-6xl space-y-6 px-8 py-8">
      <div>
        <h1 className="text-3xl font-semibold text-gray-900">Owner dashboard</h1>
        <p className="mt-1 text-sm text-gray-500">
          Every calendar on Eventful, demo sandboxes left out. &ldquo;30d&rdquo; means the last 30 days.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Calendars" value={totals.calendars} sub={`${totals.newCalendars30} new in 30d`} />
        <Stat label="Active calendars" value={totals.activeCalendars30} sub="an event, view or sign-in in 30d" />
        <Stat label="Events added" value={totals.events30} sub="in 30d" />
        <Stat label="Public page views" value={totals.views30} sub="in 30d" />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-lg border bg-white p-5">
          <h2 className="mb-4 text-sm font-medium text-gray-700">New calendars, last 6 months</h2>
          <div className="flex h-32 items-end gap-3">
            {data.signupsByMonth.map((m) => (
              <div key={m.label} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-xs text-gray-500">{m.count}</span>
                <div
                  className="w-full rounded-t bg-gray-800"
                  style={{ height: `${(m.count / maxSignups) * 90}px`, minHeight: m.count ? 4 : 0 }}
                />
                <span className="text-xs text-gray-400">{m.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border bg-white p-5">
          <h2 className="mb-1 text-sm font-medium text-gray-700">Flyer scans, 30d</h2>
          <p className="mb-4 text-xs text-gray-400">
            {totals.scans30} scans, about {money(totals.scanCost30)} estimated from token counts.
          </p>
          {data.scansByModel.length === 0 ? (
            <p className="text-sm text-gray-500">No scans yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-gray-500">
                <tr>
                  <th className="pb-2 font-medium">Model</th>
                  <th className="pb-2 font-medium">Scans</th>
                  <th className="pb-2 font-medium">Failed</th>
                  <th className="pb-2 font-medium">Published</th>
                  <th className="pb-2 font-medium">$/scan</th>
                  <th className="pb-2 font-medium">Avg sec</th>
                </tr>
              </thead>
              <tbody>
                {data.scansByModel.map((r) => (
                  <tr key={r.model} className="border-t">
                    <td className="py-2 text-gray-900">{r.model}</td>
                    <td className="py-2">{r.scans}</td>
                    <td className="py-2">{pct(r.failed, r.scans)}</td>
                    <td className="py-2">{pct(r.published, r.scans)}</td>
                    <td className="py-2">{money(r.cost / r.scans)}</td>
                    <td className="py-2">{r.avgSeconds.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="rounded-lg border bg-white p-5">
        <h2 className="mb-1 text-sm font-medium text-gray-700">Flyer scan accuracy, last 90 days</h2>
        <p className="mb-4 text-xs text-gray-400">
          What the AI read compared with the approved event, over {data.accuracy.scored} published scans. Fields
          marked * lean toward the AI, since people start from its wording.
        </p>
        {data.accuracy.scored === 0 ? (
          <p className="text-sm text-gray-500">No published scans yet. This fills in as flyers are scanned and approved.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-7">
            {data.accuracy.byField.map((f) => (
              <div key={f.field} className="rounded-md border p-3 text-center">
                <p className="text-2xl font-bold text-gray-900">{pct(f.correct, data.accuracy.scored)}</p>
                <p className="mt-0.5 text-xs text-gray-400">
                  {f.field}
                  {f.strict ? "" : "*"}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="overflow-x-auto rounded-lg border bg-white p-5">
        <h2 className="mb-4 text-sm font-medium text-gray-700">Calendars</h2>
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="text-left text-xs text-gray-500">
            <tr>
              <th className="pb-2 font-medium">Calendar</th>
              <th className="pb-2 font-medium">Owner</th>
              <th className="pb-2 font-medium">Created</th>
              <th className="pb-2 font-medium">Events</th>
              <th className="pb-2 font-medium">Added 30d</th>
              <th className="pb-2 font-medium">Pending</th>
              <th className="pb-2 font-medium">Views 30d</th>
              <th className="pb-2 font-medium">Scans 30d</th>
              <th className="pb-2 font-medium">Last sign-in</th>
              <th className="pb-2 font-medium">Last activity</th>
            </tr>
          </thead>
          <tbody>
            {data.calendars.map((c) => (
              <tr key={c.id} className="border-t align-top">
                <td className="py-2">
                  <a
                    href={`/embed/${c.slug}/calendar`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-gray-900 hover:underline"
                  >
                    {c.name}
                  </a>
                  <span className="block text-xs text-gray-400">{c.slug}</span>
                </td>
                <td className="py-2 text-gray-600">{c.ownerEmail ?? "–"}</td>
                <td className="py-2 text-gray-600">{ago(c.createdAt, now)}</td>
                <td className="py-2">{c.events}</td>
                <td className="py-2">{c.events30}</td>
                <td className="py-2">{c.pending}</td>
                <td className="py-2">{c.views30}</td>
                <td className="py-2">{c.scans30}</td>
                <td className="py-2 text-gray-600">{ago(c.lastLogin, now)}</td>
                <td className="py-2 text-gray-600">{ago(c.lastActivity, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-3xl font-bold text-gray-900">{value}</p>
      <p className="mt-0.5 text-xs text-gray-400">{sub}</p>
    </div>
  );
}
