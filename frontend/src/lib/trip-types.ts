export interface TripDates {
  start: string;
  end: string;
  total_days: number;
}

export interface TripBudget {
  total: number;
  currency: string;
  per_day: number;
}

export interface TripActivity {
  id: string;
  day: number;
  name: string;
  time: string;
  cost: number;
  category: string;
}

export interface TripSummary {
  total_cost: number;
  total_days: number;
  activity_count: number;
  highlights: string[];
}

export interface TripState {
  destination: string | null;
  dates: TripDates | null;
  budget: TripBudget | null;
  activities: TripActivity[];
  summary: TripSummary | null;
}
