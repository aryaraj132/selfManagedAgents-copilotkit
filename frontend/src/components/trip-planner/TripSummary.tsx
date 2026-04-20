import type { TripSummary as TripSummaryType } from "@/lib/trip-types";

interface TripSummaryProps {
  summary: TripSummaryType;
}

export function TripSummary({ summary }: TripSummaryProps) {
  return (
    <div
      className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3"
      data-testid="trip-summary"
    >
      <h3 className="text-xs font-semibold text-blue-700 dark:text-blue-300 uppercase tracking-wide mb-2">
        Trip Summary
      </h3>
      <div className="space-y-1.5 text-sm">
        <div className="flex justify-between">
          <span className="text-gray-600 dark:text-gray-400">Duration</span>
          <span className="font-medium">{summary.total_days ?? 0} days</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600 dark:text-gray-400">Activities</span>
          <span className="font-medium">{summary.activity_count ?? 0}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600 dark:text-gray-400">Total Cost</span>
          <span className="font-medium">
            ${(summary.total_cost ?? 0).toLocaleString()}
          </span>
        </div>
      </div>
      {summary.highlights.length > 0 && (
        <div className="mt-2 pt-2 border-t border-blue-200 dark:border-blue-800">
          <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">
            Highlights
          </div>
          <ul className="text-xs space-y-0.5">
            {summary.highlights.map((h, i) => (
              <li key={i} className="text-gray-700 dark:text-gray-300">
                • {h}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
