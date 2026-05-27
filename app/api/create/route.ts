import { NextResponse } from "next/server";
import { Composio } from "@composio/core";

export async function POST(request: Request) {
  try {
    const { accountId, provider, kind, email, title, notes, startsAt, endsAt, dueAt, location } = await request.json();

    if (!accountId || !provider || !kind || !email || !title) {
      return NextResponse.json({ error: "Missing required parameters" }, { status: 400 });
    }

    const apiKey = process.env.COMPOSIO_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "COMPOSIO_API_KEY is not configured" }, { status: 500 });
    }

    const composio = new Composio({ apiKey });

    // Google Calendar
    if (provider === "google" && kind === "event") {
      console.log(`Creating Google Calendar Event for ${email}`);
      const result = await composio.tools.execute("GOOGLECALENDAR_CREATE_EVENT", {
        userId: email,
        arguments: {
          summary: title,
          description: notes || "",
          start_datetime: startsAt || new Date().toISOString(),
          end_datetime: endsAt || new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          location: location || "",
          calendar_id: "primary"
        },
        dangerouslySkipVersionCheck: true
      });

      if (result.successful) {
        const event = result.data as any;
        return NextResponse.json({
          success: true,
          item: {
            id: event.id || `g-cal-${Math.random()}`,
            accountId,
            provider: "google",
            kind: "event",
            title: event.summary || title,
            notes: event.description || notes,
            startsAt: event.start?.dateTime || event.start?.date || startsAt,
            endsAt: event.end?.dateTime || event.end?.date || endsAt,
            location: event.location || location,
            status: "scheduled"
          }
        });
      } else {
        throw new Error(result.error || "Failed to create Google Calendar event");
      }
    }

    // Google Tasks
    if (provider === "google" && kind === "task") {
      console.log(`Creating Google Task for ${email}`);
      try {
        // Attempt using standard GOOGLETASKS_CREATE_TASK slug
        const result = await composio.tools.execute("GOOGLETASKS_CREATE_TASK", {
          userId: email,
          arguments: {
            title: title,
            notes: notes || "",
            due: dueAt || ""
          },
          dangerouslySkipVersionCheck: true
        });

        if (result.successful) {
          const task = result.data as any;
          return NextResponse.json({
            success: true,
            item: {
              id: task.id || `g-task-${Math.random()}`,
              accountId,
              provider: "google",
              kind: "task",
              title: task.title || title,
              notes: task.notes || notes,
              dueAt: task.due || dueAt,
              completedAt: null,
              status: "pending"
            }
          });
        } else {
          throw new Error(result.error || "Failed to create Google Task");
        }
      } catch (err: any) {
        if (err.code === "TS-SDK::TOOL_NOT_FOUND" || err.message?.includes("not found")) {
          return NextResponse.json({
            error: "Google Tasks creation tool is not enabled or configured in your Composio workspace dashboard. Please enable it to create tasks.",
            code: "TOOL_NOT_FOUND"
          }, { status: 404 });
        }
        throw err;
      }
    }

    // Outlook Calendar
    if (provider === "microsoft" && kind === "event") {
      console.log(`Creating Outlook Calendar Event for ${email}`);
      const result = await composio.tools.execute("OUTLOOK_CALENDAR_CREATE_EVENT", {
        userId: email,
        arguments: {
          subject: title,
          body: notes || "",
          start_datetime: startsAt || new Date().toISOString(),
          end_datetime: endsAt || new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          location: location || ""
        },
        dangerouslySkipVersionCheck: true
      });

      if (result.successful) {
        const event = result.data as any;
        return NextResponse.json({
          success: true,
          item: {
            id: event.id || `m-cal-${Math.random()}`,
            accountId,
            provider: "microsoft",
            kind: "event",
            title: event.subject || title,
            notes: event.bodyPreview || event.body?.content || notes,
            startsAt: event.start?.dateTime ? new Date(event.start.dateTime + "Z").toISOString() : startsAt,
            endsAt: event.end?.dateTime ? new Date(event.end.dateTime + "Z").toISOString() : endsAt,
            location: event.location?.displayName || location,
            status: "scheduled"
          }
        });
      } else {
        throw new Error(result.error || "Failed to create Outlook Calendar event");
      }
    }

    // Outlook Tasks (Microsoft To Do)
    if (provider === "microsoft" && kind === "task") {
      console.log(`Creating Outlook To Do Task for ${email}`);
      const result = await composio.tools.execute("OUTLOOK_CREATE_TASK", {
        userId: email,
        arguments: {
          title: title,
          body: notes || "",
          dueDateTime: dueAt ? { dateTime: dueAt, timeZone: "UTC" } : undefined
        },
        dangerouslySkipVersionCheck: true
      });

      if (result.successful) {
        const task = result.data as any;
        return NextResponse.json({
          success: true,
          item: {
            id: task.id || `m-task-${Math.random()}`,
            accountId,
            provider: "microsoft",
            kind: "task",
            title: task.title || title,
            notes: task.body?.content || notes,
            dueAt: task.dueDateTime?.dateTime ? new Date(task.dueDateTime.dateTime + "Z").toISOString() : dueAt,
            completedAt: null,
            status: "pending"
          }
        });
      } else {
        throw new Error(result.error || "Failed to create Outlook task");
      }
    }

    return NextResponse.json({ error: "Unsupported provider or item kind" }, { status: 400 });
  } catch (error: any) {
    console.error("Create item error:", error);
    return NextResponse.json({ error: error.message || "Failed to create item" }, { status: 500 });
  }
}
