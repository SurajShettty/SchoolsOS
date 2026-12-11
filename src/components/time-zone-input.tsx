"use client";

/**
 * Sends the browser's time zone (e.g. "Asia/Kolkata") with a form, so the server
 * reads a <input type="datetime-local"> value in the user's zone, not its own.
 */
export function TimeZoneInput() {
  return (
    <input
      type="hidden"
      name="tz"
      ref={(el) => {
        if (el) el.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
      }}
    />
  );
}
