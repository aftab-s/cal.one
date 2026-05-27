import { NextResponse } from "next/server";

type AiMode = "briefing" | "task-tips" | "overdue-recovery";

interface AiRequest {
  mode: AiMode;
  items: any[];
  taskId?: string;
  date: string;
  timezone?: string;
}

function buildPrompt(mode: AiMode, items: any[], date: string, timezone: string, taskId?: string): string {
  const today = new Date(date);
  const dateStr = today.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  const events = items.filter((i) => i.kind === "event");
  const tasks = items.filter((i) => i.kind === "task");
  const overdueTasks = tasks.filter((i) => i.status === "overdue" || (i.dueAt && new Date(i.dueAt) < today && i.status !== "completed"));
  const pendingTasks = tasks.filter((i) => i.status === "pending" || i.status === "overdue");
  const completedTasks = tasks.filter((i) => i.status === "completed");

  const formatTask = (t: any) =>
    `- "${t.title}"${t.dueAt ? ` (due: ${new Date(t.dueAt).toLocaleDateString()})` : " (no due date)"}${t.notes ? ` — notes: ${t.notes}` : ""}`;

  const formatEvent = (e: any) =>
    `- "${e.title}"${e.startsAt ? ` at ${new Date(e.startsAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}` : ""}${e.endsAt ? `–${new Date(e.endsAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}` : ""}${e.location ? ` @ ${e.location}` : ""}`;

  if (mode === "briefing") {
    return `You are a sharp, practical productivity coach. Today is ${dateStr} (${timezone}).

CALENDAR EVENTS TODAY:
${events.length > 0 ? events.map(formatEvent).join("\n") : "No events scheduled today."}

PENDING TASKS:
${pendingTasks.length > 0 ? pendingTasks.map(formatTask).join("\n") : "No pending tasks."}

COMPLETED TASKS:
${completedTasks.length > 0 ? completedTasks.map((t) => `- "${t.title}"`).join("\n") : "None yet."}

Write a concise, actionable daily briefing with:
1. A one-line "day at a glance" summary
2. A prioritized order to tackle today's tasks (with brief reasoning for each)
3. Any calendar conflicts or time crunches to watch for
4. One practical focus tip for the day

Be direct, specific, and motivating. Use the actual task/event names. Keep it under 250 words. No generic advice — base everything on the actual data above. Use markdown with ## headings and bullet points.`;
  }

  if (mode === "task-tips") {
    const task = items.find((i) => i.id === taskId) || items[0];
    if (!task) return "No task found.";

    const otherTasks = pendingTasks.filter((t) => t.id !== task.id).slice(0, 5);

    return `You are a productivity coach helping someone complete a specific task efficiently.

TASK TO TACKLE:
Title: "${task.title}"
${task.notes ? `Notes: ${task.notes}` : ""}
${task.dueAt ? `Due: ${new Date(task.dueAt).toLocaleDateString()}` : "No due date set"}
Status: ${task.status}

OTHER ACTIVE TASKS (context):
${otherTasks.length > 0 ? otherTasks.map(formatTask).join("\n") : "None"}

TODAY'S EVENTS:
${events.length > 0 ? events.map(formatEvent).join("\n") : "No events today"}

Provide a focused, practical guide for "${task.title}" with:
1. **Time estimate** — how long this realistically takes
2. **Step-by-step breakdown** — 3–6 concrete steps to complete it
3. **Best time to do it today** — based on today's calendar
4. **Watch out for** — one potential blocker or pitfall
5. **Quick win** — the single first action to take right now (under 2 minutes)

Be specific to the actual task. No fluff. Under 200 words. Use markdown.`;
  }

  if (mode === "overdue-recovery") {
    return `You are a no-nonsense productivity coach helping someone recover from a backlog of overdue tasks.

TODAY: ${dateStr}

OVERDUE TASKS:
${overdueTasks.length > 0 ? overdueTasks.map(formatTask).join("\n") : "No overdue tasks — great!"}

ALL PENDING TASKS:
${pendingTasks.length > 0 ? pendingTasks.map(formatTask).join("\n") : "None"}

TODAY'S CALENDAR (time constraints):
${events.length > 0 ? events.map(formatEvent).join("\n") : "Calendar is clear today"}

Write a realistic overdue recovery plan with:
1. **Triage** — categorize each overdue task as: Do Today / Reschedule / Drop (with one-line reasoning)
2. **Today's recovery order** — ordered list of what to tackle and roughly when
3. **Prevention tip** — one specific habit change to avoid this pile-up again

Be honest and pragmatic — if something should be dropped or rescheduled, say so. Use the actual task names. Under 250 words. Markdown format.`;
  }

  return "Invalid mode.";
}

export async function POST(request: Request) {
  try {
    const { mode, items, taskId, date, timezone = "UTC" }: AiRequest = await request.json();

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "GROQ_API_KEY is not configured" }, { status: 500 });
    }

    if (!mode || !items || !date) {
      return NextResponse.json({ error: "Missing required fields: mode, items, date" }, { status: 400 });
    }

    const prompt = buildPrompt(mode, items, date, timezone, taskId);

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [
          {
            role: "system",
            content: "You are a sharp, concise productivity coach. Always respond in markdown. Be specific, practical, and direct. Never use filler phrases like 'Great question!' or 'Certainly!'. Get straight to the point."
          },
          { role: "user", content: prompt }
        ],
        temperature: 0.7,
        max_tokens: 600,
        stream: true
      })
    });

    if (!response.ok) {
      const err = await response.text();
      console.error("[AI] Groq API error:", err);
      return NextResponse.json({ error: "Groq API error", detail: err }, { status: response.status });
    }

    // Stream the response back to the client
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const reader = response.body!.getReader();
        const decoder = new TextDecoder();

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split("\n").filter((l) => l.startsWith("data: "));

            for (const line of lines) {
              const data = line.slice(6);
              if (data === "[DONE]") continue;
              try {
                const parsed = JSON.parse(data);
                const text = parsed.choices?.[0]?.delta?.content;
                if (text) {
                  controller.enqueue(encoder.encode(text));
                }
              } catch {
                // skip malformed SSE lines
              }
            }
          }
        } finally {
          controller.close();
          reader.releaseLock();
        }
      }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Transfer-Encoding": "chunked",
        "Cache-Control": "no-cache"
      }
    });
  } catch (error: any) {
    console.error("[AI] Route error:", error);
    return NextResponse.json({ error: error.message || "AI request failed" }, { status: 500 });
  }
}
