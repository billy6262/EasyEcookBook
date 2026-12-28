import type { ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import clsx from "clsx";

export type SectionId = "ready" | "planned" | "templates";

interface Props {
  id: SectionId;
  title: string;
  count: number;
  isLoading: boolean;
  empty: ReactNode;
  controls?: ReactNode;
  /** What dropping the dragged card here does. Null when it can't be dropped here. */
  dropHint: string | null;
  children: ReactNode;
}

export default function PlannerSection({
  id,
  title,
  count,
  isLoading,
  empty,
  controls,
  dropHint,
  children,
}: Props) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !dropHint });

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "min-w-0 rounded-xl transition-shadow",
        dropHint && "ring-2 ring-offset-8 ring-offset-gray-50 dark:ring-offset-gray-900",
        dropHint && (isOver ? "ring-green-500" : "ring-green-200 dark:ring-green-900")
      )}
    >
      <h2 className="flex items-baseline justify-between gap-2 text-base font-semibold text-gray-700 mb-3">
        <span>
          {title}
          {count > 0 && (
            <span className="ml-2 text-sm font-normal text-gray-400">({count})</span>
          )}
        </span>
        {dropHint && (
          <span className="text-xs font-medium text-green-700 dark:text-green-400">{dropHint}</span>
        )}
      </h2>
      {count > 0 && controls}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-20 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : count === 0 ? (
        <div className="border border-dashed border-gray-300 rounded-xl p-6 text-center text-sm text-gray-400">
          {empty}
        </div>
      ) : (
        <div className="space-y-3">{children}</div>
      )}
    </section>
  );
}
