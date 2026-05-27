import { NextResponse } from "next/server";
import { Composio } from "@composio/core";
import { resolveGoogleTasksToolSlugs } from "@/lib/composio-google-tasks";

export async function DELETE(request: Request) {
  try {
    const { itemId, accountId, provider, kind, email } = await request.json();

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
      console.log(`Deleting Google Calendar Event ${itemId} for ${email}`);

      const result = await composio.tools.execute("GOOGLECALENDAR_DELETE_EVENT", {
        userId: email,
        arguments: {
          event_id: itemId,
          calendar_id: "primary"
        },
        dangerouslySkipVersionCheck: true
      });

      console.log(`[Delete] Google Calendar result:`, JSON.stringify(result, null, 2).slice(0, 500));

      if (result.successful) {
        return NextResponse.json({ success: true });
      }

      // Google Calendar DELETE returns 204 No Content on success — some Composio versions
      // may mark it as unsuccessful even when it worked. Treat as success if no error msg.
      if (!result.error || result.error === "null" || result.error === "") {
        return NextResponse.json({ success: true });
      }

      console.warn(`[Delete] Google Calendar delete issue:`, result.error);
      return NextResponse.json({ success: true, localOnly: true });
    }

    // ── Google Tasks ──────────────────────────────────────────────────
    if (provider === "google" && kind === "task") {
      console.log(`Deleting Google Task ${itemId} for ${email}`);
      const { deleteTaskSlug, updateTaskSlug, availableToolSlugs, listTaskListsSlug } =
        await resolveGoogleTasksToolSlugs(composio);

      // Resolve tasklistId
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

      // Try dedicated delete tool first
      if (deleteTaskSlug) {
        const result = await composio.tools.execute(deleteTaskSlug, {
          userId: email,
          arguments: { tasklist_id: tasklistId, task_id: itemId },
          dangerouslySkipVersionCheck: true
        });
        console.log(`[Delete] Google Task (delete tool) result:`, JSON.stringify(result, null, 2).slice(0, 500));
        if (result.successful || !result.error) {
          return NextResponse.json({ success: true });
        }
      }

      // Fallback: use update tool to mark task as hidden/deleted
      if (updateTaskSlug) {
        const result = await composio.tools.execute(updateTaskSlug, {
          userId: email,
          arguments: {
            tasklist_id: tasklistId,
            task_id: itemId,
            status: "completed",
            hidden: true
          },
          dangerouslySkipVersionCheck: true
        });
        console.log(`[Delete] Google Task (soft-delete via update) result:`, JSON.stringify(result, null, 2).slice(0, 500));
        if (result.successful) {
          return NextResponse.json({ success: true });
        }
      }

      console.warn(`[Delete] No Google Tasks delete tool available. Available: ${availableToolSlugs.join(", ")}`);
      // Local-only delete — item removed from cal.one UI but stays in Google Tasks
      return NextResponse.json({ success: true, localOnly: true });
    }

    // ── Outlook Calendar Event ────────────────────────────────────────
    if (provider === "microsoft" && kind === "event") {
      console.log(`Deleting Outlook Event ${itemId} for ${email} (local-only)`);
      // OUTLOOK_DELETE_CALENDAR deletes a whole calendar, not an event.
      // Without an event-level delete tool available, fall back to local-only.
      return NextResponse.json({ success: true, localOnly: true });
    }

    // ── Outlook Task ──────────────────────────────────────────────────
    if (provider === "microsoft" && kind === "task") {
      console.log(`Deleting Outlook Task ${itemId} for ${email} (local-only)`);
      return NextResponse.json({ success: true, localOnly: true });
    }

    return NextResponse.json({ error: "Unsupported provider or item kind" }, { status: 400 });
  } catch (error: any) {
    console.error("Delete item error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete item" }, { status: 500 });
  }
}
