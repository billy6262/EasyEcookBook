import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLiveUpdates } from "../hooks/useLiveUpdates";
import ThemeToggle from "./ThemeToggle";

const NAV_LINKS = [
  { to: "/recipes", label: "Recipes" },
  { to: "/planner", label: "Planner" },
  { to: "/collections", label: "Collections" },
  { to: "/events", label: "Events" },
  { to: "/about", label: "About" },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  useLiveUpdates(!!user);

  useEffect(() => setMenuOpen(false), [pathname]);

  const links = user?.is_staff ? [...NAV_LINKS, { to: "/admin", label: "Admin" }] : NAV_LINKS;

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center gap-4">
            <Link to="/" className="text-xl font-bold text-green-600">
              EasyECookBook
            </Link>

            {/* Desktop */}
            <div className="hidden lg:flex items-center gap-6 min-w-0">
              {links.map((l) => (
                <Link key={l.to} to={l.to} className="text-sm text-gray-600 hover:text-gray-900">
                  {l.label}
                </Link>
              ))}
              <span className="text-sm text-gray-400 truncate max-w-56" title={user?.email}>
                {user?.email}
              </span>
              <ThemeToggle />
              <button onClick={logout} className="text-sm text-red-500 hover:text-red-700">
                Logout
              </button>
            </div>

            {/* Mobile */}
            <div className="flex lg:hidden items-center gap-1">
              <ThemeToggle className="w-10 h-10 flex items-center justify-center text-lg leading-none" />
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                aria-expanded={menuOpen}
                aria-controls="mobile-menu"
                className="w-10 h-10 -mr-2 flex items-center justify-center text-gray-600 hover:text-gray-900"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d={menuOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"}
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {menuOpen && (
          <div id="mobile-menu" className="lg:hidden border-t px-4 sm:px-6 py-2">
            {links.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setMenuOpen(false)}
                className="block py-3 text-base text-gray-700 hover:text-gray-900"
              >
                {l.label}
              </Link>
            ))}
            <div className="flex items-center justify-between gap-4 border-t mt-2 pt-2">
              <span className="text-sm text-gray-400 truncate min-w-0">{user?.email}</span>
              <button
                onClick={logout}
                className="py-2 text-sm text-red-500 hover:text-red-700 flex-shrink-0"
              >
                Logout
              </button>
            </div>
          </div>
        )}
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
