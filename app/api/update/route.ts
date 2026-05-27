import { NextResponse } from "next/server";
import { Composio } from "@composio/core";
import { resolveGoogleTasksToolSlugs } from "@/lib/composio-google-tasks";

/** Discover the Google Calendar event patch/update tool slug at runtime. */
async function resolveCalendarUpdateSlug(composio: Composio): Promise<string> {
  try {
    const rawTools = await (composio.tools as any).getRawComposioTools({
      toolkits: ["googlecalendar"],
      limit: 500
    });
    const tools: any[] = Array.isArray(rawTools) ? rawTools : (rawTools?.items ?? []);
    const slugs: string[] = tools.map((t: any) => t.slug).filter(Boolean);
    console.log("[Update] Available Google Calendar tools:", slugs.join(", "));

    // Priority order: dedicated patch/update event tools
    const candidates = [
      "GOOGLECALENDAR_PATCH_EVENT",
      "GOOGLECALENDAR_UPDATE_EVENT",
      "GOOGLECALENDAR_EVENTS_PATCH",
      "GOOGLECALENDAR_EVENTS_UPDATE"
    ];
    for (const c of candidates) {
      if (slugs.includes(c)) return c;
    }
    // Fuzzy match
    const match = slugs.find(
      (s) => (s.includes("PATCH") || s.includes("UPDATE")) && s.includes("EVENT")
    );
    return match ?? "";
  } catch {
    return "";
  }
}

export async function PUT(request: Request) {
  try {
    const { itemId, accountId, provider, kind, email, title, notes, startsAt, endsAt, dueAt, location, status } =
      await request.json();

    if (!itemId || !accountId || !provider || !kind || !email) {
      return NextResponse.json({ error: "Missing required parameters" }, { status: 400 });
    }

    const apiKey = process.env.COMPOSIO_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "COMPOSIO_API_KEY is not configured" }, { status: 500 });
    }

    const composio = new Composio({ apiKey });

    // ── Google Calendar Event ──────────────────────────────────────────
    if (provider === "google" && kind === "event") {
      console.log(`Updating Google Calendar Event ${itemId} for ${email}`);

      // Find the actual patch tool — do NOT use CREATE_EVENT (creates duplicates)
      const patchSlug = await resolveCalendarUpdateSlug(composio);
      console.log(`[Update] Calendar patch tool: ${patchSlug || "none found — local-only"}`);

      if (patchSlug) {
        const result = await composio.tools.execute(patchSlug, {
          userId: email,
          arguments: {
            event_id: itemId,
            calendar_id: "primary",
            summary: title,
            description: notes || "",
            start_datetime: startsAt,
            end_datetime: endsAt,
            location: location || ""
          },
          dangerouslySkipVersionCheck: true
        });

        console.log(`[Update] Calendar patch result:`, JSON.stringify(result, null, 2).slice(0, 600));

        if (result.successful) {
          const event = result.data as any;
          return NextResponse.json({
            success: true,
            item: {
              id: event.id || itemId,
              accountId,
              provider: "google",
              kind: "event",
              title: event.summary || title,
              notes: event.description || notes || "",
              startsAt: event.start?.dateTime || event.start?.date || startsAt,
              endsAt: event.end?.dateTime || event.end?.date || endsAt,
              location: event.location || location || "",
              status: event.status === "cancelled" ? "completed" : "scheduled"
            }
          });
        }

        console.warn(`[Update] Calendar patch failed:`, result.error);
      }

      // Fallback: local-only (don't call CREATE — that creates duplicates)
      console.warn(`[Update] Google Calendar update local-only for event ${itemId}`);
      return NextResponse.json({
        success: true,
        localOnly: true,
        item: {
          id: itemId, accountId, provider: "google", kind: "event",
          title, notes: notes || "", startsAt, endsAt, location: location || "", status: "scheduled"
        }
      });
    }

    // ── Google Tasks ──────────────────────────────────────────────────
    if (provider === "google" && kind === "task") {
      console.log(`Updating Google Task ${itemId} for ${email}`);
      const { updateTaskSlug, availableToolSlugs, listTaskListsSlug } = await resolveGoogleTasksToolSlugs(composio);

      if (!updateTaskSlug) {
        console.warn(`[Update] No Google Tasks update tool found. Available: ${availableToolSlugs.join(", ")}`);
        return NextResponse.json({
          success: true,
          localOnly: true,
          item: { id: itemId, accountId, provider: "google", kind: "task", title, notes: notes || "", dueAt, status: status || "pending" }
        });
      }

      // Resolve the real tasklist ID
      let tasklistId = "@default";
      if (listTaskListsSlug) {
        try {
          const listsResult = await composio.tools.execute(listTaskListsSlug, {
            userId: email,
            arguments: {},
            dangerouslySkipVersionCheck: true
          });
          if (listsResult.successful && listsResult.data) {
            const lists: any[] = Array.isArray(listsResult.data)
              ? listsResult.data
              : Array.isArray(listsResult.data.items)
                ? listsResult.data.items
                : [];
            if (lists.length > 0) tasklistId = lists[0].id;
          }
        } catch {
          // stick with @default
        }
      }

      const isCompleted = status === "completed";
      console.log(`[Update] Using tasklist_id=${tasklistId}, task_id=${itemId}, tool=${updateTaskSlug}`);

      const result = await composio.tools.execute(updateTaskSlug, {
        userId: email,
        arguments: {
          // Field names confirmed from API error: tasklist_id and task_id (with underscores)
          tasklist_id: tasklistId,
          task_id: itemId,
          title: title,
          notes: notes || "",
          due: dueAt || "",
          status: isCompleted ? "completed" : "needsAction"
        },
        dangerouslySkipVersionCheck: true
      });

      console.log(`[Update] Google Task result:`, JSON.stringify(result, null, 2).slice(0, 800));

      if (result.successful) {
        const task = result.data as any;
        return NextResponse.json({
          success: true,
          item: {
            id: task.id || itemId,
            accountId,
            provider: "google",
            kind: "task",
            title: task.title || title,
            notes: task.notes || notes || "",
            dueAt: task.due || dueAt || "",
            completedAt: task.completed || (isCompleted ? new Date().toISOString() : null),
            status: task.status === "completed" ? "completed" : "pending"
          }
        });
      }

      console.warn(`[Update] Google Task update failed:`, result.error);
      return NextResponse.json({
        success: true,
        localOnly: true,
        item: { id: itemId, accountId, provider: "google", kind: "task", title, notes: notes || "", dueAt, status: status || "pending" }
      });
    }

    // ── Outlook Calendar Event ────────────────────────────────────────
    if (provider === "microsoft" && kind === "event") {
      console.log(`Updating Outlook Event ${itemId} for ${email} (local-only — update tool not available)`);
      return NextResponse.json({
        success: true,
        localOnly: true,
        item: { id: itemId, accountId, provider: "microsoft", kind: "event", title, notes: notes || "", startsAt, endsAt, location: location || "", status: "scheduled" }
      });
    }

    // ── Outlook Task ──────────────────────────────────────────────────
    if (provider === "microsoft" && kind === "task") {
      console.log(`Updating Outlook Task ${itemId} for ${email} (local-only — update tool not available)`);
      return NextResponse.json({
        success: true,
        localOnly: true,
        item: { id: itemId, accountId, provider: "microsoft", kind: "task", title, notes: notes || "", dueAt, status: status || "pending" }
      });
    }

    return NextResponse.json({ error: "Unsupported provider or item kind" }, { status: 400 });
  } catch (error: any) {
    console.error("Update item error:", error);
    return NextResponse.json({ error: error.message || "Failed to update item" }, { status: 500 });
  }
}
