import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { DndContext, DragOverlay, pointerWithin, useDroppable, type DragEndEvent } from "@dnd-kit/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { plannerApi, type PlannedMeal } from "../../api/planner";
import DraggableMeal from "../../components/planner/DraggableMeal";
import PlannerHeader from "../../components/planner/PlannerHeader";
import StatusBadge from "../../components/planner/StatusBadge";
import { useMealDragSensors } from "../../hooks/useMealDragSensors";
import { addDays, startOfWeek, toDateKey } from "../../utils/dates";

const NO_DATE = "none";

function WeekMeal({ meal }: { meal: PlannedMeal }) {
  return (
    <Link
      to={`/planner/${meal.id}`}
      draggable={false}
      className={clsx(
        "block bg-white rounded-lg border p-2.5 hover:shadow-md transition-shadow",
        meal.status === "cooked" && "opacity-60"
      )}
    >
      <span className="block text-sm font-medium text-gray-900 leading-snug break-words mb-1.5">
        <span className="line-clamp-3">{meal.display_name}</span>
      </span>
      <StatusBadge status={meal.status} />
    </Link>
  );
}

interface DropAreaProps {
  id: string;
  dragging: boolean;
  className?: string;
  children: ReactNode;
}

function DropArea({ id, dragging, className, children }: DropAreaProps) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section
      ref={setNodeRef}
      data-day={id}
      className={clsx(
        "min-w-0 rounded-xl border p-3 transition-colors",
        className,
        dragging && "border-green-300 dark:border-green-800",
        isOver && "ring-2 ring-green-500"
      )}
    >
      {children}
    </section>
  );
}

export default function WeekPage() {
  const queryClient = useQueryClient();
  const sensors = useMealDragSensors();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [dragged, setDragged] = useState<PlannedMeal | null>(null);

  const { data: meals = [], isLoading } = useQuery({
    queryKey: ["planner-meals", "week"],
    queryFn: () => plannerApi.listMeals({ template: "false" }).then((r) => r.data),
  });

  const setDate = useMutation({
    mutationFn: ({ id, date }: { id: number; date: string | null }) =>
      plannerApi.updateMeal(id, { planned_date: date }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["planner-meals"] }),
  });

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDragged(null);
    if (!over) return;
    const meal = active.data.current?.meal as PlannedMeal;
    const date = over.id === NO_DATE ? null : String(over.id);
    if (date !== meal.planned_date) setDate.mutate({ id: meal.id, date });
  };

  // Show a dropped meal on its new day while the change is being saved.
  const dateOf = (meal: PlannedMeal) =>
    setDate.isPending && setDate.variables.id === meal.id
      ? setDate.variables.date
      : meal.planned_date;

  const today = toDateKey(new Date());
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const undated = meals.filter((m) => !dateOf(m) && m.status !== "cooked");
  const short = (date: Date) =>
    date.toLocaleDateString(undefined, { month: "short", day: "numeric" });

  const renderMeal = (meal: PlannedMeal) => (
    <DraggableMeal key={meal.id} meal={meal} disabled={meal.status === "cooked"}>
      <WeekMeal meal={meal} />
    </DraggableMeal>
  );

  const navButton =
    "px-3 py-2 border rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors";

  return (
    <div>
      <PlannerHeader />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-base font-semibold text-gray-700">
          {short(days[0])} – {short(days[6])}
        </h2>
        <div className="flex gap-2">
          <button
            onClick={() => setWeekStart(addDays(weekStart, -7))}
            aria-label="Previous week"
            className={navButton}
          >
            ←
          </button>
          <button onClick={() => setWeekStart(startOfWeek(new Date()))} className={navButton}>
            This week
          </button>
          <button
            onClick={() => setWeekStart(addDays(weekStart, 7))}
            aria-label="Next week"
            className={navButton}
          >
            →
          </button>
        </div>
      </div>

      {setDate.isError && (
        <p role="alert" className="mb-4 text-sm text-red-500">
          Couldn't move that meal. Please try again.
        </p>
      )}

      {isLoading ? (
        <div className="h-64 bg-gray-100 rounded-xl animate-pulse" />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={({ active }) => setDragged(active.data.current?.meal as PlannedMeal)}
          onDragCancel={() => setDragged(null)}
          onDragEnd={handleDragEnd}
        >
          <DropArea id={NO_DATE} dragging={!!dragged} className="border-dashed mb-4">
            <h3 className="text-sm font-semibold text-gray-600 mb-2">No date yet</h3>
            {undated.length === 0 ? (
              <p className="text-sm text-gray-400">Every meal has a day. Drop one here to clear it.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {undated.map(renderMeal)}
              </div>
            )}
          </DropArea>

          <div className="grid grid-cols-1 lg:grid-cols-7 gap-3">
            {days.map((day) => {
              const key = toDateKey(day);
              return (
                <DropArea
                  key={key}
                  id={key}
                  dragging={!!dragged}
                  className={clsx(
                    "lg:min-h-64",
                    key === today && "bg-green-50 dark:bg-green-900/20 border-green-300"
                  )}
                >
                  <div className="flex items-center justify-between gap-1 mb-2">
                    <h3 className="text-sm text-gray-600">
                      <span className="font-semibold">
                        {day.toLocaleDateString(undefined, { weekday: "short" })}
                      </span>{" "}
                      {day.getDate()}
                      {key === today && <span className="sr-only"> (today)</span>}
                    </h3>
                    <Link
                      to={`/planner/new?date=${key}`}
                      aria-label={`Plan a meal for ${short(day)}`}
                      className="w-8 h-8 -my-1 -mr-1 flex items-center justify-center rounded text-gray-400 hover:text-green-600"
                    >
                      +
                    </Link>
                  </div>
                  <div className="space-y-2">
                    {meals.filter((m) => dateOf(m) === key).map(renderMeal)}
                  </div>
                </DropArea>
              );
            })}
          </div>
          <DragOverlay dropAnimation={null}>
            {dragged && (
              <div className="rotate-1 shadow-lg rounded-lg cursor-grabbing">
                <WeekMeal meal={dragged} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}
