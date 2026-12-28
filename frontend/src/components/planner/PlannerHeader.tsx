import { Link, NavLink } from "react-router-dom";
import clsx from "clsx";

const VIEWS = [
  { to: "/planner", label: "Board" },
  { to: "/planner/week", label: "Week" },
];

export default function PlannerHeader() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Meal Planner</h1>
        <nav className="flex rounded-lg border text-sm overflow-hidden" aria-label="Planner view">
          {VIEWS.map((view) => (
            <NavLink
              key={view.to}
              to={view.to}
              end
              className={({ isActive }) =>
                clsx(
                  "px-3 py-1.5",
                  isActive ? "bg-green-600 text-white" : "text-gray-500 hover:bg-gray-50"
                )
              }
            >
              {view.label}
            </NavLink>
          ))}
        </nav>
      </div>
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
  );
}
