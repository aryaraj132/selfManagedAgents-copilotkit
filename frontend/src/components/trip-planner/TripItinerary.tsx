import type { TripState, TripActivity } from "@/lib/trip-types";

interface TripItineraryProps {
  trip: TripState;
}

const CATEGORY_COLORS: Record<string, string> = {
  sightseeing: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  food: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
  culture: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  relaxation: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  transport: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  shopping: "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300",
  general: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
};

function ActivityCard({ activity }: { activity: TripActivity }) {
  const colorClass =
    CATEGORY_COLORS[activity.category] || CATEGORY_COLORS.general;

  return (
    <div
      className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3 shadow-sm"
      data-testid={`activity-${activity.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium text-sm truncate">{activity.name}</div>
          <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            {activity.time}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-medium">
            ${(activity.cost ?? 0).toLocaleString()}
          </div>
          <span
            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${colorClass}`}
          >
            {activity.category}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TripItinerary({ trip }: TripItineraryProps) {
  const totalDays = trip.dates?.total_days || 0;
  const activitiesByDay: Record<number, TripActivity[]> = {};
  const activities = trip.activities || [];
  for (const a of activities) {
    if (!activitiesByDay[a.day]) activitiesByDay[a.day] = [];
    activitiesByDay[a.day].push(a);
  }

  for (const day in activitiesByDay) {
    activitiesByDay[day].sort((a, b) => a.time.localeCompare(b.time));
  }

  const days = totalDays > 0
    ? Array.from({ length: totalDays }, (_, i) => i + 1)
    : Object.keys(activitiesByDay)
        .map(Number)
        .sort((a, b) => a - b);

  return (
    <div
      className="flex-1 overflow-y-auto bg-gray-50 dark:bg-gray-950 p-4"
      data-testid="trip-itinerary"
    >
      {days.length === 0 && activities.length === 0 ? (
        <div className="flex items-center justify-center h-full text-gray-400 dark:text-gray-500">
          <div className="text-center">
            <div className="text-4xl mb-2">&#9992;&#65039;</div>
            <div className="text-sm">
              Ask the AI to plan your trip and activities will appear here
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6 max-w-xl mx-auto">
          {days.map((day) => {
            const dayActivities = activitiesByDay[day] || [];
            const dayDate =
              trip.dates?.start
                ? (() => {
                    const d = new Date(trip.dates!.start);
                    d.setDate(d.getDate() + day - 1);
                    return d.toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    });
                  })()
                : null;
            const dayTotal = dayActivities.reduce(
              (sum, a) => sum + a.cost,
              0,
            );

            return (
              <div key={day} data-testid={`day-${day}`}>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                    Day {day}
                    {dayDate && (
                      <span className="text-xs font-normal text-gray-400 ml-2">
                        {dayDate}
                      </span>
                    )}
                  </h3>
                  {dayActivities.length > 0 && (
                    <span className="text-xs text-gray-500">
                      ${dayTotal.toLocaleString()}
                    </span>
                  )}
                </div>
                {dayActivities.length > 0 ? (
                  <div className="space-y-2">
                    {dayActivities.map((a) => (
                      <ActivityCard key={a.id} activity={a} />
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-gray-400 italic py-2">
                    No activities yet
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
