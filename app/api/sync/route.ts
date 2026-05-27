import { NextResponse } from "next/server";
import { Composio } from "@composio/core";
import type { UnifiedItem } from "@/lib/types";
import { resolveGoogleTasksToolSlugs } from "@/lib/composio-google-tasks";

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
            const { listTaskSlug, listTaskListsSlug, availableToolSlugs, toolkitVersion } = await resolveGoogleTasksToolSlugs(composio);

            if (!listTaskSlug) {
              console.warn(
                `[Sync Warning] No Google Tasks list tool found for ${email}. Available slugs: ${availableToolSlugs.join(", ") || "none"}`
              );
              return;
            }

            console.log(`[Google Tasks] Using tool: ${listTaskSlug}, taskLists tool: ${listTaskListsSlug || "none"}`);

            // ── Step 1: Get all task list IDs ──
            let taskListIds: string[] = [];

            if (listTaskListsSlug) {
              const listsResult = await composio.tools.execute(listTaskListsSlug, {
                userId: email,
                arguments: {},
                dangerouslySkipVersionCheck: true
              });
              console.log(`[Google Tasks] Task lists result:`, JSON.stringify(listsResult, null, 2).slice(0, 1000));
              if (listsResult.successful && listsResult.data) {
                const lists: any[] = Array.isArray(listsResult.data)
                  ? listsResult.data
                  : Array.isArray(listsResult.data.items)
                    ? listsResult.data.items
                    : [];
                taskListIds = lists.map((l: any) => l.id).filter(Boolean);
              }
            }

            // Only fall back to @default if no real list IDs were discovered
            // (avoids fetching the same list twice)
            if (taskListIds.length === 0) taskListIds.push("@default");
            console.log(`[Google Tasks] Fetching from task lists:`, taskListIds);

            // ── Step 2: Fetch tasks from each list, dedup by task ID ──
            const seenTaskIds = new Set<string>();
            const pushTask = (task: any) => {
              if (task.deleted === true || !task.title) return;
              const taskId = task.id || `g-task-${Math.random()}`;
              if (seenTaskIds.has(taskId)) return; // skip duplicates across lists
              seenTaskIds.add(taskId);
              // Google Tasks status is 'needsAction' or 'completed'
              const isDone = task.status === "completed";
              unifiedItems.push({
                id: taskId,
                accountId: acc.id,
                provider: "google",
                kind: "task",
                title: task.title,
                notes: task.notes || "",
                dueAt: task.due || new Date().toISOString(),
                completedAt: task.completed || null,
                status: isDone ? "completed" : "pending"
              });
            };

            for (const taskListId of taskListIds) {
              try {
                const result = await composio.tools.execute(listTaskSlug, {
                  userId: email,
                  arguments: { tasklistId: taskListId },
                  dangerouslySkipVersionCheck: true
                });

                console.log(`[Google Tasks] List "${taskListId}" result:`, JSON.stringify(result, null, 2).slice(0, 1000));

                if (!result.successful || !result.data) {
                  console.warn(`[Google Tasks] List "${taskListId}" not successful:`, result.error);
                  continue;
                }

                const raw = result.data;
                if (Array.isArray(raw)) {
                  raw.forEach(pushTask);
                } else if (Array.isArray(raw.items)) {
                  raw.items.forEach(pushTask);
                } else if (Array.isArray(raw.tasks)) {
                  raw.tasks.forEach(pushTask);
                }
              } catch (listErr: any) {
                console.warn(`[Google Tasks] Error fetching list "${taskListId}":`, listErr?.message ?? listErr);
              }
            }

            console.log(`[Google Tasks] Total tasks pushed for ${email}: ${unifiedItems.filter(i => i.provider === "google" && i.kind === "task").length}`);

          } catch (err: any) {
            if (err.code === "TS-SDK::TOOL_NOT_FOUND") {
              console.warn(`[Sync Warning] Google Tasks list tool is not enabled/configured in your Composio dashboard for ${email}.`);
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
