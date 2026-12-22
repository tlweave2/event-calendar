"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { updateEmbedSettings } from "@/lib/actions/update-tenant";
import CalendarStylePicker from "./CalendarStylePicker";

const FONT_OPTIONS = [
  { value: "system-ui", label: "System Default" },
  { value: "Inter", label: "Inter" },
  { value: "Roboto", label: "Roboto" },
  { value: "Open Sans", label: "Open Sans" },
  { value: "Lato", label: "Lato" },
  { value: "Poppins", label: "Poppins" },
  { value: "Merriweather", label: "Merriweather" },
  { value: "Playfair Display", label: "Playfair Display" },
  { value: "Nunito", label: "Nunito" },
  { value: "Montserrat", label: "Montserrat" },
];

export type EmbedPreviewSettings = {
  fontFamily: string;
  defaultView: string;
  cardStyle: string;
  showFlyerGallery: boolean;
  hideHeader: boolean;
  hideSearch: boolean;
  hideCategories: boolean;
  hideSubmit: boolean;
  bgColor: string;
  darkMode: boolean;
};

type Props = {
  tenantId: string;
  primaryColor: string | null;
  embedFontFamily: string | null;
  embedDefaultView: string;
  embedCardStyle: string;
  embedShowFlyerGallery: boolean;
  embedHideSearch: boolean;
  embedHideCategories: boolean;
  embedHideSubmit: boolean;
  embedHideHeader: boolean;
  embedBgColor: string | null;
  embedDarkMode: boolean;
  onPreviewChange?: (settings: EmbedPreviewSettings) => void;
};

export default function EmbedSettingsForm({ tenantId, onPreviewChange, ...initial }: Props) {
  const [fontFamily, setFontFamily] = useState(initial.embedFontFamily ?? "system-ui");
  const [defaultView, setDefaultView] = useState(initial.embedDefaultView);
  const [cardStyle, setCardStyle] = useState(initial.embedCardStyle ?? "modern");
  const [showFlyerGallery, setShowFlyerGallery] = useState(initial.embedShowFlyerGallery);
  const [hideSearch, setHideSearch] = useState(initial.embedHideSearch);
  const [hideCategories, setHideCategories] = useState(initial.embedHideCategories);
  const [hideSubmit, setHideSubmit] = useState(initial.embedHideSubmit);
  const [hideHeader, setHideHeader] = useState(initial.embedHideHeader);
  const [bgColor, setBgColor] = useState(initial.embedBgColor ?? "");
  const [darkMode, setDarkMode] = useState(initial.embedDarkMode);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    onPreviewChange?.({ fontFamily, defaultView, cardStyle, showFlyerGallery, hideHeader, hideSearch, hideCategories, hideSubmit, bgColor, darkMode });
  // onPreviewChange is a stable callback ref — omitting it is intentional
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontFamily, defaultView, cardStyle, showFlyerGallery, hideHeader, hideSearch, hideCategories, hideSubmit, bgColor, darkMode]);

  const handleSave = async () => {
    setSaving(true);
    const result = await updateEmbedSettings({
      tenantId,
      embedFontFamily: fontFamily === "system-ui" ? null : fontFamily,
      embedDefaultView: defaultView as "list" | "grid",
      embedCardStyle: cardStyle as "modern" | "compact" | "image" | "minimal" | "poster",
      embedShowFlyerGallery: showFlyerGallery,
      embedHideSearch: hideSearch,
      embedHideCategories: hideCategories,
      embedHideSubmit: hideSubmit,
      embedHideHeader: hideHeader,
      embedBgColor: bgColor || null,
      embedDarkMode: darkMode,
    });
    setSaving(false);
    if (result.success) {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    }
  };

  return (
    <div className="space-y-6 rounded-lg border bg-white p-6">
      <div>
        <p className="text-sm text-gray-500">
          These are the defaults for your embed. They can be overridden per-embed using URL parameters on the iframe.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1">
          <Label>Font Family</Label>
          <p className="text-xs text-gray-400">
            The typeface used in your embedded calendar. &quot;System Default&quot; uses
            the visitor&apos;s browser default font. Google Fonts like Poppins or
            Merriweather give a more branded look.
          </p>
          <Select value={fontFamily} onValueChange={(value) => setFontFamily(value ?? "system-ui")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {FONT_OPTIONS.map((f) => (
                <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label>Default View</Label>
          <p className="text-xs text-gray-400">
            Which layout visitors see first, a scrollable list of events or a
            monthly calendar grid. Visitors can always switch between the two.
          </p>
          <Select value={defaultView} onValueChange={(value) => setDefaultView(value ?? "grid")}>
            <SelectTrigger className="h-12 text-base"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="list">List</SelectItem>
              <SelectItem value="grid">Calendar Grid</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label>Background Color</Label>
          <p className="text-xs text-gray-400">
            The background behind your calendar embed. Use &quot;transparent&quot; to match
            your website background, or enter a hex color like #f9fafb.
          </p>
          <div className="flex items-center gap-2">
            <Input
              value={bgColor}
              onChange={(e) => setBgColor(e.target.value)}
              placeholder="#f9fafb or transparent"
              className="flex-1"
            />
            {bgColor && bgColor !== "transparent" && (
              <div
                className="h-9 w-9 shrink-0 rounded border"
                style={{ backgroundColor: bgColor }}
              />
            )}
          </div>
        </div>

        <div className="sm:col-span-2">
          <CalendarStylePicker
            value={cardStyle}
            onChange={setCardStyle}
            accentColor={initial.primaryColor ?? "#2563eb"}
          />
        </div>
      </div>

      <div className="space-y-3">
        <Label className="text-xs uppercase tracking-wide text-gray-400">Show / Hide Elements</Label>
        <p className="text-xs text-gray-400 mb-2">
          Control which parts of the calendar are visible to visitors.
        </p>
        {[
          {
            label: "Hide header & name",
            value: hideHeader,
            set: setHideHeader,
            hint: "Remove the organization name and logo from the top of the calendar",
          },
          {
            label: "Hide search bar",
            value: hideSearch,
            set: setHideSearch,
            hint: "Remove the text search box from the top of the calendar",
          },
          {
            label: "Hide category filter",
            value: hideCategories,
            set: setHideCategories,
            hint: "Remove the category dropdown so visitors see all events",
          },
          {
            label: 'Hide "Submit an Event" link',
            value: hideSubmit,
            set: setHideSubmit,
            hint: "Remove the link that lets visitors submit new events from the calendar",
          },
          {
            label: "Dark mode",
            value: darkMode,
            set: setDarkMode,
            hint: "Use a dark background, useful if your website has a dark theme",
          },
          {
            label: "Show flyer gallery",
            value: showFlyerGallery,
            set: setShowFlyerGallery,
            hint: "Display a row of event flyer thumbnails at the bottom of the calendar",
          },
        ].map((item) => (
          <label key={item.label} className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={item.value}
              onChange={(e) => item.set(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300"
            />
            <div>
              <span className="text-sm text-gray-700">{item.label}</span>
              <p className="text-xs text-gray-400">{item.hint}</p>
            </div>
          </label>
        ))}
      </div>

      <div className="flex items-center gap-3 border-t pt-4">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save Settings"}
        </Button>
        {saved && <span className="text-sm text-green-600">Saved!</span>}
      </div>
    </div>
  );
}
