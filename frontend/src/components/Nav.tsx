import { useState, useEffect } from "react";

export function Nav() {
  const [editorMode, setEditorMode] = useState<
    "fe-tools" | "be-only" | "trip-planner"
  >("fe-tools");

  // Sync with App state via window
  useEffect(() => {
    const mode = (window as any).__templateEditorMode;
    if (mode) setEditorMode(mode);
  }, []);

  const handleModeToggle = (
    newMode: "fe-tools" | "be-only" | "trip-planner",
  ) => {
    setEditorMode(newMode);
    const setter = (window as any).__templateEditorSetMode;
    if (setter) setter(newMode);
  };

  return (
    <header className="border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-6 py-3 flex items-center justify-between">
      <span className="text-lg font-semibold">AG-UI Client Demo</span>
      <div className="flex items-center gap-4">
        <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
          <button
            onClick={() => handleModeToggle("fe-tools")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              editorMode === "fe-tools"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            FE Tools
          </button>
          <button
            onClick={() => handleModeToggle("be-only")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              editorMode === "be-only"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            BE Only
          </button>
          <button
            onClick={() => handleModeToggle("trip-planner")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              editorMode === "trip-planner"
                ? "bg-emerald-500 text-white shadow-sm"
                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            Trip Planner
          </button>
        </div>
      </div>
    </header>
  );
}
