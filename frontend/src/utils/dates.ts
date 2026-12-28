/** YYYY-MM-DD in local time, the format the API uses for planned dates. */
export function toDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** The Sunday that starts the week containing this date. */
export function startOfWeek(date: Date): Date {
  return addDays(date, -date.getDay());
}
