import { addDays, addHours, setHours, setMinutes } from "date-fns";
import type { ConnectedAccount, UnifiedItem } from "@/lib/types";

function atTime(base: Date, dayOffset: number, hour: number, minute = 0) {
  return setMinutes(setHours(addDays(base, dayOffset), hour), minute).toISOString();
}

export function createMockAccounts(): ConnectedAccount[] {
  return [
    {
      id: "google-work",
      provider: "google",
      label: "Work (Google)",
      email: "aftab@company.io",
      services: ["calendar", "task"],
      connected: true,
      color: "#1A73E8"
    },
    {
      id: "google-personal",
      provider: "google",
      label: "Personal (Google)",
      email: "aftab.m@gmail.com",
      services: ["calendar", "task"],
      connected: false,
      color: "#34A853"
    },
    {
      id: "microsoft-studio",
      provider: "microsoft",
      label: "Studio (Outlook)",
      email: "aftab@designstudio.co",
      services: ["calendar", "task"],
      connected: true,
      color: "#0078D4"
    },
    {
      id: "microsoft-home",
      provider: "microsoft",
      label: "Home (Microsoft)",
      email: "aftab.home@outlook.com",
      services: ["calendar", "task"],
      connected: false,
      color: "#7C3AED"
    }
  ];
}

export function createMockItems(base = new Date()): UnifiedItem[] {
  return [
    {
      id: "item-1",
      accountId: "google-work",
      provider: "google",
      kind: "event",
      title: "Sprint planning — Q3 roadmap",
      notes: "Review velocity metrics. Finalize feature priorities for next 2 weeks.",
      startsAt: atTime(base, 0, 9, 30),
      endsAt: atTime(base, 0, 10, 15),
      reminderAt: atTime(base, 0, 9, 10),
      location: "Conference Room B",
      status: "scheduled"
    },
    {
      id: "item-2",
      accountId: "microsoft-studio",
      provider: "microsoft",
      kind: "event",
      title: "Client review — Nexus rebrand",
      notes: "Present revised brand guidelines. Bring printed color swatches.",
      startsAt: atTime(base, 0, 14, 0),
      endsAt: atTime(base, 0, 15, 0),
      reminderAt: atTime(base, 0, 13, 30),
      location: "Zoom",
      status: "scheduled"
    },
    {
      id: "item-3",
      accountId: "google-work",
      provider: "google",
      kind: "task",
      title: "Update API documentation",
      notes: "Add authentication examples and rate limit section to v2 docs.",
      dueAt: atTime(base, 0, 16, 30),
      reminderAt: atTime(base, 0, 15, 45),
      status: "pending"
    },
    {
      id: "item-4",
      accountId: "microsoft-studio",
      provider: "microsoft",
      kind: "task",
      title: "Send revised SOW to legal",
      notes: "Include updated timeline and payment milestones.",
      dueAt: atTime(base, -1, 18, 0),
      reminderAt: atTime(base, -1, 17, 0),
      status: "pending"
    },
    {
      id: "item-5",
      accountId: "google-personal",
      provider: "google",
      kind: "event",
      title: "Dinner — Amara's birthday",
      notes: "Reservation confirmed for 6. Bring gift.",
      startsAt: atTime(base, 1, 19, 30),
      endsAt: atTime(base, 1, 21, 0),
      reminderAt: atTime(base, 1, 18, 45),
      location: "The Table, Koramangala",
      status: "scheduled"
    },
    {
      id: "item-6",
      accountId: "microsoft-home",
      provider: "microsoft",
      kind: "task",
      title: "Book train tickets to Mysore",
      notes: "Friday evening departure preferred. Check Shatabdi availability.",
      dueAt: atTime(base, 2, 11, 0),
      reminderAt: atTime(base, 2, 10, 0),
      status: "pending"
    },
    {
      id: "item-7",
      accountId: "google-work",
      provider: "google",
      kind: "event",
      title: "1:1 with Priya — performance sync",
      notes: "Discuss promotion timeline and project handover.",
      startsAt: atTime(base, 2, 11, 30),
      endsAt: atTime(base, 2, 12, 30),
      reminderAt: atTime(base, 2, 11, 10),
      status: "scheduled"
    },
    {
      id: "item-8",
      accountId: "microsoft-studio",
      provider: "microsoft",
      kind: "task",
      title: "Close resolved support tickets",
      notes: "Archive threads older than 7 days with no response.",
      dueAt: addHours(base, 4).toISOString(),
      status: "pending"
    }
  ];
}
