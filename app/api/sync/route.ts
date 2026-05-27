import { NextResponse } from "next/server";
import { Composio } from "@composio/core";
import type { UnifiedItem } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const { accounts } = await request.json();

    if (!accounts || !Array.isArray(accounts)) {
      return NextResponse.json({ error: "Invalid accounts payload" }, { status: 400 });
    }

    const apiKey = process.env.COMPOSIO_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "COMPOSIO_API_KEY is not configured" }, { status: 500 });
    }

    const composio = new Composio({ apiKey });
    const unifiedItems: UnifiedItem[] = [];

    // Process each account in parallel
    await Promise.all(
      accounts.map(async (acc) => {
        if (!acc.connected) return;

        const email = acc.email;

        // Fetch Google Calendar Events
        if (acc.provider === "google" && acc.services.includes("calendar")) {
          try {
            console.log(`Syncing Google Calendar for ${email}`);
            const now = new Date();
            const timeMin = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7).toISOString();
            const timeMax = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30).toISOString();

            const result = await composio.tools.execute("GOOGLECALENDAR_EVENTS_LIST_ALL_CALENDARS", {
              userId: email,
              arguments: {
                time_min: timeMin,
                time_max: timeMax,
                response_detail: "full"
              },
              dangerouslySkipVersionCheck: true
            });

            if (result.successful && result.data) {
              const events = (result.data.events as any[]) || [];
              events.forEach((item) => {
                const event = item.event;
                if (!event) return;
                unifiedItems.push({
                  id: event.id || `g-cal-${Math.random()}`,
                  accountId: acc.id,
                  provider: "google",
                  kind: "event",
                  title: event.summary || "Untitled Event",
                  notes: event.description || "",
                  startsAt: event.start?.dateTime || event.start?.date || "",
                  endsAt: event.end?.dateTime || event.end?.date || "",
                  location: event.location || "",
                  status: event.status === "cancelled" ? "completed" : "scheduled"
                });
              });
            }
          } catch (err) {
            console.error(`Error syncing Google Calendar for ${email}:`, err);
          }
        }

        // Fetch Google Tasks
        if (acc.provider === "google" && acc.services.includes("task")) {
          try {
            console.log(`Syncing Google Tasks for ${email}`);
            const result = await composio.tools.execute("GOOGLETASKS_GET_ALL_TASKS", {
              userId: email,
              dangerouslySkipVersionCheck: true
            });

            if (result.successful && result.data) {
              const tasks = (result.data.items as any[]) || (result.data.tasks as any[]) || [];
              tasks.forEach((task) => {
                unifiedItems.push({
                  id: task.id || `g-task-${Math.random()}`,
                  accountId: acc.id,
                  provider: "google",
                  kind: "task",
                  title: task.title || "Untitled Task",
                  notes: task.notes || "",
                  dueAt: task.due || "",
                  completedAt: task.completed || null,
                  status: task.status === "completed" ? "completed" : "pending"
                });
              });
            }
          } catch (err: any) {
            if (err.code === "TS-SDK::TOOL_NOT_FOUND") {
              console.warn(`[Sync Warning] GOOGLETASKS_GET_ALL_TASKS is not enabled/configured in your Composio dashboard for ${email}.`);
            } else {
              console.error(`Error syncing Google Tasks for ${email}:`, err);
            }
          }
        }

        // Fetch Microsoft Outlook Calendar
        if (acc.provider === "microsoft" && acc.services.includes("calendar")) {
          try {
            console.log(`Syncing Microsoft Outlook Calendar for ${email}`);
            const now = new Date();
            const startDateTime = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7).toISOString();
            const endDateTime = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30).toISOString();

            const result = await composio.tools.execute("OUTLOOK_GET_CALENDAR_VIEW", {
              userId: email,
              arguments: {
                start_date_time: startDateTime,
                end_date_time: endDateTime
              },
              dangerouslySkipVersionCheck: true
            });

            if (result.successful && result.data) {
              const events = (result.data.value as any[]) || (result.data.items as any[]) || [];
              events.forEach((event) => {
                unifiedItems.push({
                  id: event.id || `m-cal-${Math.random()}`,
                  accountId: acc.id,
                  provider: "microsoft",
                  kind: "event",
                  title: event.subject || "Untitled Event",
                  notes: event.bodyPreview || event.body?.content || "",
                  startsAt: event.start?.dateTime ? new Date(event.start.dateTime + "Z").toISOString() : "",
                  endsAt: event.end?.dateTime ? new Date(event.end.dateTime + "Z").toISOString() : "",
                  location: event.location?.displayName || "",
                  status: event.isCancelled ? "completed" : "scheduled"
                });
              });
            }
          } catch (err) {
            console.error(`Error syncing Outlook Calendar for ${email}:`, err);
          }
        }

        // Fetch Microsoft Outlook / To Do Tasks
        if (acc.provider === "microsoft" && acc.services.includes("task")) {
          try {
            console.log(`Syncing Microsoft To Do for ${email}`);
            const result = await composio.tools.execute("OUTLOOK_GET_TASKS", {
              userId: email,
              dangerouslySkipVersionCheck: true
            });

            if (result.successful && result.data) {
              const tasks = (result.data.value as any[]) || (result.data.items as any[]) || [];
              tasks.forEach((task) => {
                unifiedItems.push({
                  id: task.id || `m-task-${Math.random()}`,
                  accountId: acc.id,
                  provider: "microsoft",
                  kind: "task",
                  title: task.title || task.subject || "Untitled Task",
                  notes: task.body?.content || "",
                  dueAt: task.dueDateTime?.dateTime ? new Date(task.dueDateTime.dateTime + "Z").toISOString() : "",
                  completedAt: task.completedDateTime?.dateTime ? new Date(task.completedDateTime.dateTime + "Z").toISOString() : null,
                  status: task.status === "completed" ? "completed" : "pending"
                });
              });
            }
          } catch (err: any) {
            if (err.code === "TS-SDK::TOOL_NOT_FOUND") {
              console.warn(`[Sync Warning] OUTLOOK_GET_TASKS is not enabled/configured in your Composio dashboard for ${email}.`);
            } else {
              console.error(`Error syncing Outlook Tasks for ${email}:`, err);
            }
          }
        }
      })
    );

    return NextResponse.json({ items: unifiedItems });
  } catch (error: any) {
    console.error("Sync error:", error);
    return NextResponse.json({ error: error.message || "Failed to sync accounts" }, { status: 500 });
  }
}
