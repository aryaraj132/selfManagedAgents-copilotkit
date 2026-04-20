import type { TripState } from "@/lib/trip-types";
import { TripSummary } from "./TripSummary";

interface TripControlsProps {
  trip: TripState;
}

export function TripControls({ trip }: TripControlsProps) {
  return (
    <div className="w-64 border-r border-gray-200 dark:border-gray-700 flex flex-col overflow-y-auto bg-gray-50 dark:bg-gray-900">
      <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
          Trip Details
        </h2>
      </div>

      <div className="p-4 space-y-4">
        {/* Destination */}
        <div data-testid="trip-destination">
          <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Destination
          </label>
          <div className="mt-1 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">
            {trip.destination || (
              <span className="text-gray-400 italic">Not set</span>
            )}
          </div>
        </div>

        {/* Dates */}
        <div data-testid="trip-dates">
          <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Dates
          </label>
          <div className="mt-1 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">
            {trip.dates ? (
              <div>
                <div>
                  {trip.dates.start} → {trip.dates.end}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">
                  {trip.dates.total_days} day
                  {trip.dates.total_days !== 1 ? "s" : ""}
                </div>
              </div>
            ) : (
              <span className="text-gray-400 italic">Not set</span>
            )}
          </div>
        </div>

        {/* Budget */}
        <div data-testid="trip-budget">
          <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Budget
          </label>
          <div className="mt-1 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">
            {trip.budget ? (
              <div>
                <div className="font-medium">
                  {trip.budget.currency ?? "USD"} {(trip.budget.total ?? 0).toLocaleString()}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">
                  ~{trip.budget.currency ?? "USD"} {(trip.budget.per_day ?? 0).toLocaleString()}
                  /day
                </div>
                {(trip.activities || []).length > 0 && (
                  <div className="mt-1">
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>Spent</span>
                      <span>
                        {trip.budget.currency}{" "}
                        {(trip.activities || [])
                          .reduce((sum, a) => sum + a.cost, 0)
                          .toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, ((trip.activities || []).reduce((sum, a) => sum + a.cost, 0) / trip.budget.total) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <span className="text-gray-400 italic">Not set</span>
            )}
          </div>
        </div>

        {/* Summary */}
        {trip.summary && <TripSummary summary={trip.summary} />}
      </div>
    </div>
  );
}
