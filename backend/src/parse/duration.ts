const TEXT_DURATION = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/gi;

/** Reads durations like "1 hour 5 minutes" or "1 hr 30 mins" as whole minutes. */
export function parseTextDuration(text: string): number | undefined {
  let total = 0;
  let found = false;
  for (const match of text.matchAll(TEXT_DURATION)) {
    found = true;
    const amount = Number(match[1]);
    total += /^h/i.test(match[2]) ? amount * 60 : amount;
  }
  return found ? Math.round(total) : undefined;
}

const ISO_DURATION =
  /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i;

/** Reads ISO 8601 durations such as "PT1H5M" (schema.org recipe times) as whole minutes. */
export function parseIsoDuration(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const match = ISO_DURATION.exec(value.trim());
  if (!match || match.slice(1).every((part) => part === undefined)) return undefined;
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return Math.round(days * 1440 + hours * 60 + minutes + seconds / 60);
}
