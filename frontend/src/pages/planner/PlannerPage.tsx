import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isMealStale, plannerApi, type PlannedMeal } from "../../api/planner";
import DraggableMeal from "../../components/planner/DraggableMeal";
import MealCard from "../../components/planner/MealCard";
import PlannerSection, { type SectionId } from "../../components/planner/PlannerSection";
import SelectableMeal from "../../components/planner/SelectableMeal";
import TemplateCard from "../../components/planner/TemplateCard";

const STALENESS_KEY = "easyecookbook_staleness_days";

function loadStaleDays(): number {
  try {
    const v = localStorage.getItem(STALENESS_KEY);
    return v ? Math.max(1, parseInt(v)) : 3;
  } catch {
    return 3;
  }
}

type Drop = { hint: string; run: (meal: PlannedMeal) => Promise<unknown> };

/** What dropping a meal on each section does. A missing entry can't be dropped there. */
function dropsFor(meal: PlannedMeal): Partial<Record<SectionId, Drop>> {
  if (meal.is_template) {
    return { planned: { hint: "Drop to plan a copy", run: (m) => plannerApi.duplicate(m.id) } };
  }
  const templates: Drop = {
    hint: "Drop to save a copy",
    run: (m) => plannerApi.saveAsTemplate(m.id),
  };
  return meal.status === "shopped"
    ? {
        planned: { hint: "Drop to plan again", run: (m) => plannerApi.moveMeal(m.id, "planned") },
        templates,
      }
    : {
        ready: { hint: "Drop to mark shopped", run: (m) => plannerApi.moveMeal(m.id, "shopped") },
        templates,
      };
}

export default function PlannerPage() {
  const [staleDays, setStaleDays] = useState(loadStaleDays);
  const [shopSort, setShopSort] = useState<"chrono" | "alpha">("chrono");

  const { data: plannedMeals = [], isLoading: loadingPlanned } = useQuery({
    queryKey: ["planner-meals", "planned"],
    queryFn: () =>
      plannerApi.listMeals({ status: "planned,shopping", template: "false" }).then((r) => r.data),
  });

  const { data: shoppedMeals = [], isLoading: loadingShopped } = useQuery({
    queryKey: ["planner-meals", "shopped"],
    queryFn: () =>
      plannerApi.listMeals({ status: "shopped", template: "false" }).then((r) => r.data),
  });

  const { data: templates = [], isLoading: loadingTemplates } = useQuery({
    queryKey: ["planner-meals", "templates"],
    queryFn: () => plannerApi.listMeals({ template: "true" }).then((r) => r.data),
  });

  const sortedShopped = [...shoppedMeals].sort((a, b) =>
    shopSort === "alpha"
      ? a.display_name.localeCompare(b.display_name)
      : new Date(a.shopped_at ?? a.created_at).getTime() -
        new Date(b.shopped_at ?? b.created_at).getTime()
  );

  const queryClient = useQueryClient();
  const [dragged, setDragged] = useState<PlannedMeal | null>(null);
  const [selected, setSelected] = useState<Set<number> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // A short press-and-hold starts a drag on touch, so the page still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );
  const drops = dragged ? dropsFor(dragged) : {};

  const drop = useMutation({
    mutationFn: ({ meal, run }: { meal: PlannedMeal; run: Drop["run"] }) => run(meal),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["planner-meals"] }),
  });

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDragged(null);
    const meal = active.data.current?.meal as PlannedMeal;
    const action = over && dropsFor(meal)[over.id as SectionId];
    if (action) drop.mutate({ meal, run: action.run });
  };

  const shop = useMutation({
    mutationFn: (ids: number[]) => plannerApi.shopMeals(ids).then((res) => res.data.ids),
    onSuccess: (ids) => {
      queryClient.invalidateQueries({ queryKey: ["planner-meals"] });
      setSelected(null);
      setNotice(`Added ${ids.length} meal${ids.length === 1 ? "" : "s"} to your shopping list.`);
    },
  });

  const selectable = plannedMeals.filter((m) => m.status === "planned");
  const selectedIds = selectable.filter((m) => selected?.has(m.id)).map((m) => m.id);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const staleCount = shoppedMeals.filter((m) => isMealStale(m, staleDays)).length;

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Meal Planner</h1>
        <div className="flex gap-2">
          <Link
            to="/planner/shopping"
            className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition-colors"
          >
            🛒 Shopping List
          </Link>
          <Link
            to="/planner/new"
            className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors"
          >
            + New Meal
          </Link>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-2 mb-4 px-4 py-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg"
        >
          {notice}
          <Link to="/planner/shopping" className="font-medium underline">
            View shopping list
          </Link>
        </p>
      )}
      {drop.isError && (
        <p role="alert" className="mb-4 text-sm text-red-500">
          Couldn't move that meal. Please try again.
        </p>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragStart={({ active }) => {
          setNotice(null);
          setDragged(active.data.current?.meal as PlannedMeal);
        }}
        onDragCancel={() => setDragged(null)}
        onDragEnd={handleDragEnd}
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-6">
          <PlannerSection
            id="ready"
            title="Ready to Cook"
            dropHint={drops.ready?.hint ?? null}
            count={sortedShopped.length}
            isLoading={loadingShopped}
            empty="Nothing ready yet. Meals move here once you mark them as shopped."
            controls={
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex rounded-lg border text-xs overflow-hidden">
                  {(["chrono", "alpha"] as const).map((sort) => (
                    <button
                      key={sort}
                      onClick={() => setShopSort(sort)}
                      aria-pressed={shopSort === sort}
                      className={`px-3 py-2 sm:px-2 sm:py-1 ${
                        shopSort === sort
                          ? "bg-green-600 text-white"
                          : "text-gray-500 hover:bg-gray-50"
                      }`}
                    >
                      {sort === "chrono" ? "Date" : "A–Z"}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-1 text-xs text-gray-400">
                  {staleCount > 0 && (
                    <span className="text-amber-600 mr-1">{staleCount} stale</span>
                  )}
                  ⚠ after
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={staleDays}
                    onChange={(e) => {
                      const v = Math.max(1, parseInt(e.target.value) || 3);
                      setStaleDays(v);
                      localStorage.setItem(STALENESS_KEY, String(v));
                    }}
                    className="w-12 border rounded px-1 py-1.5 sm:py-0.5 text-xs text-center focus:outline-none focus:ring-1 focus:ring-green-500"
                  />
                  days
                </label>
              </div>
            }
          >
            {sortedShopped.map((meal) => (
              <DraggableMeal key={meal.id} meal={meal}>
                <MealCard meal={meal} staleDays={staleDays} />
              </DraggableMeal>
            ))}
          </PlannerSection>

          <PlannerSection
            id="planned"
            title="Planned"
            dropHint={drops.planned?.hint ?? null}
            count={plannedMeals.length}
            isLoading={loadingPlanned}
            empty={
              <>
                <p className="mb-3">No meals planned.</p>
                <Link to="/planner/new" className="text-green-600 hover:underline">
                  Plan a meal →
                </Link>
              </>
            }
            controls={
              selected ? (
                <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 mb-3 p-2 bg-white border rounded-xl shadow-sm">
                  <button
                    onClick={() => shop.mutate(selectedIds)}
                    disabled={selectedIds.length === 0 || shop.isPending}
                    className="flex-1 px-3 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    {shop.isPending ? "Adding…" : `🛒 Shop for ${selectedIds.length || "…"}`}
                  </button>
                  <button
                    onClick={() =>
                      setSelected(
                        selectedIds.length === selectable.length
                          ? new Set()
                          : new Set(selectable.map((m) => m.id))
                      )
                    }
                    className="px-3 py-2 border rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors"
                  >
                    {selectedIds.length === selectable.length ? "None" : "All"}
                  </button>
                  <button
                    onClick={() => setSelected(null)}
                    className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
                  >
                    Cancel
                  </button>
                  {shop.isError && (
                    <p className="basis-full text-xs text-red-500">
                      Couldn't add these to your shopping list. Please try again.
                    </p>
                  )}
                </div>
              ) : selectable.length > 0 ? (
                <button
                  onClick={() => {
                    setNotice(null);
                    shop.reset();
                    setSelected(new Set());
                  }}
                  className="text-sm text-green-600 hover:underline mb-3"
                >
                  Select meals to shop for
                </button>
              ) : null
            }
          >
            {plannedMeals.map((meal) =>
              selected ? (
                <SelectableMeal
                  key={meal.id}
                  meal={meal}
                  selected={selected.has(meal.id)}
                  onToggle={() => toggle(meal.id)}
                />
              ) : (
                <DraggableMeal key={meal.id} meal={meal}>
                  <MealCard meal={meal} staleDays={staleDays} />
                </DraggableMeal>
              )
            )}
          </PlannerSection>

          <PlannerSection
            id="templates"
            title="Templates"
            dropHint={drops.templates?.hint ?? null}
            count={templates.length}
            isLoading={loadingTemplates}
            empty={
              <>
                <p className="mb-3">No templates yet. Save a meal as a template, or start one.</p>
                <Link to="/planner/new?template=1" className="text-green-600 hover:underline">
                  New template →
                </Link>
              </>
            }
            controls={
              <Link
                to="/planner/new?template=1"
                className="inline-block text-sm text-green-600 hover:underline mb-3"
              >
                + New template
              </Link>
            }
          >
            {templates.map((meal) => (
              <DraggableMeal key={meal.id} meal={meal}>
                <TemplateCard meal={meal} />
              </DraggableMeal>
            ))}
          </PlannerSection>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className="rotate-1 shadow-lg rounded-xl cursor-grabbing">
              <MealCard meal={dragged} staleDays={staleDays} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
