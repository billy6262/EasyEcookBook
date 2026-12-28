import type { ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import clsx from "clsx";
import type { PlannedMeal } from "../../api/planner";

interface Props {
  meal: PlannedMeal;
  disabled?: boolean;
  children: ReactNode;
}

export default function DraggableMeal({ meal, disabled, children }: Props) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: meal.id,
    data: { meal },
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      // Stops the tap that follows a press and hold from opening the meal.
      onTouchEnd={(e) => isDragging && e.cancelable && e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={clsx(
        "select-none [-webkit-touch-callout:none]",
        !disabled && "cursor-grab",
        isDragging && "opacity-40"
      )}
    >
      {children}
    </div>
  );
}
