export type Provider = "google" | "microsoft";
export type ServiceType = "calendar" | "task";
export type ItemKind = "event" | "task";
export type DashboardView = "today" | "week" | "agenda" | "day" | "week-grid" | "month" | "settings";
export type ThemeMode = "light" | "dark";
export type ItemStatus = "scheduled" | "pending" | "completed" | "overdue";

export interface ConnectedAccount {
  id: string;
  provider: Provider;
  label: string;
  email: string;
  services: ServiceType[];
  connected: boolean;
  color: string;
}

export interface UnifiedItem {
  id: string;
  accountId: string;
  provider: Provider;
  kind: ItemKind;
  title: string;
  notes: string;
  startsAt?: string;
  endsAt?: string;
  dueAt?: string;
  reminderAt?: string;
  completedAt?: string | null;
  location?: string;
  status: ItemStatus;
}
