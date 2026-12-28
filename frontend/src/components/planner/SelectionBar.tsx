import type { ReactNode } from "react";

interface Props {
  allSelected: boolean;
  onToggleAll: () => void;
  onCancel: () => void;
  error: string | null;
  /** The buttons that act on the selected meals. */
  children: ReactNode;
}

export default function SelectionBar({
  allSelected,
  onToggleAll,
  onCancel,
  error,
  children,
}: Props) {
  return (
    <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 mb-3 p-2 bg-white border rounded-xl shadow-sm">
      {children}
      <button
        onClick={onToggleAll}
        className="px-3 py-2 border rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors"
      >
        {allSelected ? "None" : "All"}
      </button>
      <button onClick={onCancel} className="px-3 py-2 text-sm text-gray-500 hover:text-gray-700">
        Cancel
      </button>
      {error && (
        <p role="alert" className="basis-full text-xs text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
