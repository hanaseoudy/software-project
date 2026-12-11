export interface PublicActivity {
  id: string;
  name: string;
  description: string;
  time?: string;
  cost?: number;
  currency?: string;
  images: string[];
}

export interface PublicBudgetEntry {
  id: string;
  category: string;
  description?: string;
  amount: number;
  currency: string;
}

export interface PublicTransportCost {
  id: string;
  mode: string;
  fromCityId: string;
  toCityId: string;
  amount: number;
  currency: string;
}

export interface PublicItineraryDay {
  id: string;
  dayNumber: number;
  cityId: string;
  date: string;
  activities: PublicActivity[];
  budgetEntries: PublicBudgetEntry[];
  transportCosts: PublicTransportCost[];
}

export interface PublicItinerary {
  id: string;
  title: string;
  countryIds: string[];
  startDate: string;
  visibility: "PUBLIC";
  dayCount: number;
  author: { name: string | null };
  days: PublicItineraryDay[];
}
