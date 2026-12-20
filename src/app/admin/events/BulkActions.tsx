"use client";

import { useMemo, useState, useTransition } from "react";
import { formatInZone } from "@/lib/event-time";
import { useTimeZone } from "@/lib/time-zone-context";
import Link from "next/link";
import { bulkModerateEvents } from "@/lib/actions/bulk-moderate";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type EventRow = {
  id: string;
  title: string;
  seriesId: string | null;
  startAt: string | Date;
  category: { name: string } | null;
  submitterName: string | null;
  submitterEmail: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
};

export default function BulkActions({ events }: { events: EventRow[] }) {
  const zone = useTimeZone();
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [isPending, startTransition] = useTransition();

  const filtered = search
    ? events.filter((event) =>
        event.title.toLowerCase().includes(search.toLowerCase()) ||
        event.submitterName?.toLowerCase().includes(search.toLowerCase()) ||
        event.submitterEmail?.toLowerCase().includes(search.toLowerCase())
      )
    : events;

  const selectedCount = selected.length;
  const allSelected = filtered.length > 0 && filtered.every((event) => selected.includes(event.id));

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggleAll = () => {
    setSelected((current) => {
      if (allSelected) {
        return current.filter((id) => !filtered.some((event) => event.id === id));
      }

      const merged = new Set(current);
      filtered.forEach((event) => merged.add(event.id));
      return Array.from(merged);
    });
  };

  const toggleOne = (eventId: string) => {
    setSelected((current) =>
      current.includes(eventId)
        ? current.filter((id) => id !== eventId)
        : [...current, eventId]
    );
  };

  const runAction = (action: "APPROVED" | "REJECTED" | "PENDING") => {
    if (selected.length === 0) return;

    setMessage(null);
    startTransition(async () => {
      const result = await bulkModerateEvents({ eventIds: selected, action });
      if (!result.success) {
        setMessage(result.error ?? "Bulk moderation failed.");
        return;
      }

      setSelected([]);
      setMessage(`Updated ${result.updatedCount} event${result.updatedCount === 1 ? "" : "s"}.`);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white px-4 py-3">
        <div className="text-sm text-gray-500">
          {selectedCount === 0 ? "Select events to moderate." : `${selectedCount} selected`}
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            placeholder="Search events..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 w-56 text-sm"
          />
          <Button variant="outline" size="sm" onClick={toggleAll} disabled={filtered.length === 0}>
            {allSelected ? "Clear selection" : "Select all"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => runAction("PENDING")} disabled={isPending || selectedCount === 0}>
            Mark pending
          </Button>
          <Button size="sm" className="bg-green-600 text-white hover:bg-green-700" onClick={() => runAction("APPROVED")} disabled={isPending || selectedCount === 0}>
            Approve selected
          </Button>
          <Button size="sm" variant="destructive" onClick={() => runAction("REJECTED")} disabled={isPending || selectedCount === 0}>
            Reject selected
          </Button>
        </div>
      </div>

      {message && <p className="text-sm text-gray-500">{message}</p>}

      <Table className="min-w-[900px]">
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 px-4">
              <input type="checkbox" checked={allSelected} onChange={toggleAll} />
            </TableHead>
            <TableHead>Event</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Submitted by</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((event) => (
            <TableRow key={event.id} data-state={selectedSet.has(event.id) ? "selected" : undefined}>
              <TableCell className="align-top">
                <input type="checkbox" checked={selectedSet.has(event.id)} onChange={() => toggleOne(event.id)} />
              </TableCell>
              <TableCell className="max-w-xs font-medium text-gray-900">
                <div className="flex items-center gap-2">
                  <Link href={`/admin/events/${event.id}`} className="truncate hover:underline">
                    {event.title}
                  </Link>
                  {event.seriesId && (
                    <span className="shrink-0 rounded-sm border border-gray-300 px-1.5 py-0.5 text-xs font-medium text-gray-600">
                      Series
                    </span>
                  )}
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap text-gray-500">
                {formatInZone(event.startAt, "MMM d, yyyy", zone)}
              </TableCell>
              <TableCell className="text-gray-500">
                {event.category?.name ?? <span className="text-gray-300">-</span>}
              </TableCell>
              <TableCell className="max-w-xs truncate text-gray-500">
                {event.submitterName ?? "-"}
                {event.submitterEmail && <span className="ml-1 text-gray-400">({event.submitterEmail})</span>}
              </TableCell>
              <TableCell>
                <Badge variant="secondary">{event.status.charAt(0) + event.status.slice(1).toLowerCase()}</Badge>
              </TableCell>
            </TableRow>
          ))}
          {filtered.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="py-12 text-center text-sm text-gray-400">
                {search ? "No events match your search." : "No events yet."}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}