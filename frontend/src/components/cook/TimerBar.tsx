import clsx from "clsx";
import { timeLeft, type CookTimer } from "../../hooks/useTimers";

interface Props {
  timers: CookTimer[];
  now: number;
  onTogglePause: (id: number) => void;
  onAddMinute: (id: number) => void;
  onRemove: (id: number) => void;
}

function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

const button = "h-9 px-2.5 border rounded-lg text-sm flex-shrink-0 hover:bg-black/5 transition-colors";

export default function TimerBar({ timers, now, onTogglePause, onAddMinute, onRemove }: Props) {
  if (timers.length === 0) return null;

  return (
    <ul className="bg-white border-b divide-y max-h-48 overflow-y-auto" aria-label="Timers">
      {timers.map((timer) => {
        const left = timeLeft(timer, now);
        const paused = timer.endsAt === null;
        const done = !paused && left === 0;
        return (
          <li
            key={timer.id}
            className={clsx(
              "flex items-center gap-2 px-4 py-2",
              done && "bg-amber-100 dark:bg-amber-900/40"
            )}
          >
            <span
              className={clsx(
                "text-lg font-semibold tabular-nums",
                done ? "text-amber-700 dark:text-amber-300" : paused ? "text-gray-400" : "text-gray-900"
              )}
            >
              {done ? "Done" : clock(left)}
            </span>
            <span className="flex-1 min-w-0 text-xs text-gray-500 truncate" role={done ? "alert" : undefined}>
              {done && <span className="sr-only">Timer done: </span>}
              {timer.label} · {timer.recipeTitle}
            </span>
            <button onClick={() => onAddMinute(timer.id)} className={button}>
              +1 min
            </button>
            {!done && (
              <button
                onClick={() => onTogglePause(timer.id)}
                aria-label={paused ? "Resume timer" : "Pause timer"}
                className={clsx(button, "w-9")}
              >
                {paused ? "▶" : "⏸"}
              </button>
            )}
            <button
              onClick={() => onRemove(timer.id)}
              aria-label={done ? "Dismiss timer" : "Cancel timer"}
              className={clsx(button, "w-9")}
            >
              ×
            </button>
          </li>
        );
      })}
    </ul>
  );
}
