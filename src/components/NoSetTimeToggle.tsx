"use client";

/** Checkbox for an event that has a date but no set start or end time. */
export default function NoSetTimeToggle({
  checked,
  onChange,
  darkMode = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  darkMode?: boolean;
}) {
  return (
    <label className={`flex items-center gap-2 text-sm ${darkMode ? "text-gray-200" : "text-gray-700"}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-gray-300"
      />
      No set time (date only)
    </label>
  );
}
