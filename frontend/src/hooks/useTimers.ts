import { useCallback, useEffect, useState } from "react";
import { playAlarm, unlockAlarm } from "../utils/alarm";

const TIMERS_KEY = "easyecookbook_cook_timers";

export interface CookTimer {
  id: number;
  label: string;
  recipeTitle: string;
  /** When a running timer ends, in ms since the epoch. Null while paused. */
  endsAt: number | null;
  /** Time left when the timer was paused, in ms. */
  pausedMs: number;
}

function load(): CookTimer[] {
  try {
    return JSON.parse(sessionStorage.getItem(TIMERS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function timeLeft(timer: CookTimer, now: number): number {
  return timer.endsAt === null ? timer.pausedMs : Math.max(0, timer.endsAt - now);
}

/** Countdown timers for Cook Mode. They survive a page refresh. */
export function useTimers() {
  const [timers, setTimers] = useState<CookTimer[]>(load);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    sessionStorage.setItem(TIMERS_KEY, JSON.stringify(timers));
  }, [timers]);

  // After a refresh, any tap re-enables the alarm for timers that are still going.
  const hasTimers = timers.length > 0;
  useEffect(() => {
    if (!hasTimers) return;
    window.addEventListener("click", unlockAlarm);
    return () => window.removeEventListener("click", unlockAlarm);
  }, [hasTimers]);

  const running = timers.some((t) => t.endsAt !== null);
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [running]);

  const ringing = timers.some((t) => t.endsAt !== null && timeLeft(t, now) === 0);
  useEffect(() => {
    if (!ringing) return;
    playAlarm();
    const interval = setInterval(playAlarm, 2000);
    return () => clearInterval(interval);
  }, [ringing]);

  const update = (id: number, change: (timer: CookTimer) => CookTimer) =>
    setTimers((prev) => prev.map((t) => (t.id === id ? change(t) : t)));

  const start = useCallback((label: string, seconds: number, recipeTitle: string) => {
    unlockAlarm();
    const startedAt = Date.now();
    setNow(startedAt);
    setTimers((prev) => [
      ...prev,
      {
        id: Math.max(0, ...prev.map((t) => t.id)) + 1,
        label,
        recipeTitle,
        endsAt: startedAt + seconds * 1000,
        pausedMs: 0,
      },
    ]);
  }, []);

  const togglePause = (id: number) => {
    update(id, (t) =>
      t.endsAt === null
        ? { ...t, endsAt: Date.now() + t.pausedMs }
        : { ...t, endsAt: null, pausedMs: timeLeft(t, Date.now()) }
    );
  };

  const addMinute = (id: number) => {
    update(id, (t) =>
      t.endsAt === null
        ? { ...t, pausedMs: t.pausedMs + 60_000 }
        : { ...t, endsAt: Math.max(t.endsAt, Date.now()) + 60_000 }
    );
  };

  const remove = (id: number) => setTimers((prev) => prev.filter((t) => t.id !== id));

  return { timers, now, start, togglePause, addMinute, remove };
}
