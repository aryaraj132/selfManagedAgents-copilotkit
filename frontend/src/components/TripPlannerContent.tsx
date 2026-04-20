import { useCallback, useEffect, useRef } from "react";
import { useCoAgent, useCopilotChat } from "@copilotkit/react-core";
import { useFrontendTool } from "@copilotkit/react-core/v2";
import { z } from "zod";
import { Nav } from "@/components/Nav";
import { TripControls } from "@/components/trip-planner/TripControls";
import { TripItinerary } from "@/components/trip-planner/TripItinerary";
import type {
  TripState,
  TripActivity,
  TripDates,
  TripBudget,
  TripSummary,
} from "@/lib/trip-types";

function defaultTrip(): TripState {
  return {
    destination: null,
    dates: null,
    budget: null,
    activities: [],
    summary: null,
  };
}

export function TripPlannerContent() {
  const { state: tripState, setState: setTripState } =
    useCoAgent<TripState>({ name: "trip-planner" });

  const { isLoading } = useCopilotChat();

  const raw = tripState ?? defaultTrip();
  const trip: TripState = { ...raw, activities: raw.activities || [] };

  const tripRef = useRef<TripState>(trip);
  useEffect(() => {
    tripRef.current = trip;
  }, [trip]);

  const updateTrip = useCallback(
    (updater: (prev: TripState) => TripState) => {
      const next = updater(tripRef.current);
      tripRef.current = next;
      setTripState(next);
    },
    [setTripState],
  );

  useFrontendTool<{ start_date: string; end_date: string }>(
    {
      name: "set_date_range",
      description:
        "Set the travel date range. Updates the date picker in the UI.",
      parameters: z.object({
        start_date: z.string().describe("Start date (YYYY-MM-DD)"),
        end_date: z.string().describe("End date (YYYY-MM-DD)"),
      }),
      handler: async (args) => {
        const start = new Date(args.start_date);
        const end = new Date(args.end_date);
        const total_days =
          Math.ceil(
            (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
          ) + 1;
        const dates: TripDates = {
          start: args.start_date,
          end: args.end_date,
          total_days,
        };
        updateTrip((prev) => ({ ...prev, dates }));
        return { start: args.start_date, end: args.end_date, total_days };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{ amount: number; currency: string }>(
    {
      name: "set_budget",
      description:
        "Set the trip budget. Updates the budget display in the UI.",
      parameters: z.object({
        amount: z.number().describe("Total budget amount"),
        currency: z
          .string()
          .default("USD")
          .describe("Currency code (default: USD)"),
      }),
      handler: async (args) => {
        const days = tripRef.current.dates?.total_days || 1;
        const budget: TripBudget = {
          total: args.amount,
          currency: args.currency || "USD",
          per_day: Math.round(args.amount / days),
        };
        updateTrip((prev) => ({ ...prev, budget }));
        return {
          budget: args.amount,
          currency: args.currency || "USD",
          per_day_budget: budget.per_day,
        };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{ name: string; country: string }>(
    {
      name: "add_destination",
      description:
        "Set the trip destination. Updates the destination display.",
      parameters: z.object({
        name: z.string().describe("City or place name"),
        country: z.string().describe("Country name"),
      }),
      handler: async (args) => {
        const destination = `${args.name}, ${args.country}`;
        updateTrip((prev) => ({ ...prev, destination }));
        return { destination, confirmed: true };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{
    day: number;
    name: string;
    time: string;
    cost: number;
    category: string;
  }>(
    {
      name: "add_activity",
      description:
        "Add an activity to the itinerary for a specific day. Shows as a card in the UI.",
      parameters: z.object({
        day: z.number().describe("Day number (1-based)"),
        name: z.string().describe("Activity name"),
        time: z.string().describe("Time of day (e.g. '09:00')"),
        cost: z.number().describe("Estimated cost in trip currency"),
        category: z
          .string()
          .default("general")
          .describe(
            "Category: sightseeing, food, culture, relaxation, transport, shopping",
          ),
      }),
      handler: async (args) => {
        const activity: TripActivity = {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          day: args.day,
          name: args.name,
          time: args.time,
          cost: args.cost ?? 0,
          category: args.category || "general",
        };
        updateTrip((prev) => ({
          ...prev,
          activities: [...prev.activities, activity],
        }));
        return {
          activity_id: activity.id,
          day: activity.day,
          name: activity.name,
          time: activity.time,
          cost: activity.cost,
          category: activity.category,
        };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{
    activity_id: string;
    name?: string;
    time?: string;
    cost?: number;
  }>(
    {
      name: "update_activity",
      description: "Update an existing activity in the itinerary.",
      parameters: z.object({
        activity_id: z
          .string()
          .describe("ID of the activity to update"),
        name: z.string().optional().describe("New activity name"),
        time: z.string().optional().describe("New time"),
        cost: z.number().optional().describe("New cost"),
      }),
      handler: async (args) => {
        let updated: TripActivity | null = null;
        updateTrip((prev) => {
          const activities = prev.activities.map((a) => {
            if (a.id === args.activity_id) {
              updated = {
                ...a,
                ...(args.name !== undefined && { name: args.name }),
                ...(args.time !== undefined && { time: args.time }),
                ...(args.cost !== undefined && { cost: args.cost }),
              };
              return updated;
            }
            return a;
          });
          return { ...prev, activities };
        });
        return updated || { error: "Activity not found" };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{
    total_cost: number;
    total_days: number;
    activity_count: number;
    highlights: string[];
  }>(
    {
      name: "show_summary",
      description:
        "Display a trip summary card with totals and highlights.",
      parameters: z.object({
        total_cost: z.number().describe("Total trip cost"),
        total_days: z.number().describe("Total days"),
        activity_count: z.number().describe("Number of activities"),
        highlights: z
          .array(z.string())
          .default([])
          .describe("List of trip highlights"),
      }),
      handler: async (args) => {
        const summary: TripSummary = {
          total_cost: args.total_cost,
          total_days: args.total_days,
          activity_count: args.activity_count,
          highlights: args.highlights || [],
        };
        updateTrip((prev) => ({ ...prev, summary }));
        return { summary_shown: true };
      },
    },
    [updateTrip],
  );

  return (
    <div className="h-screen flex flex-col bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100">
      <Nav />
      <main className="flex-1 overflow-hidden">
        {isLoading && (
          <div className="px-4 py-1 bg-blue-50 dark:bg-blue-900/30 text-xs text-blue-600 dark:text-blue-300 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            AI is planning your trip...
          </div>
        )}
        <div className="h-full flex">
          <TripControls trip={trip} />
          <TripItinerary trip={trip} />
        </div>
      </main>
    </div>
  );
}
