# SingleCal — Real Integration Guide

This guide walks you through replacing mock data with **real** Google Calendar, Google Tasks, Microsoft Outlook, and Microsoft To Do connections. Three approaches are covered — pick the one that fits your needs.

---

## Quick Comparison

| Approach | Complexity | Cost | Control | Best For |
|---|---|---|---|---|
| **A. NextAuth.js + Direct APIs** | Medium | Free (self-hosted) | Full | Production apps, full ownership |
| **B. Composio (Managed)** | Low | Free tier / Paid | Limited | Fast prototyping, AI-agent apps |
| **C. Nango (Open Source)** | Medium | Free (self-host) / Paid cloud | High | Teams, multi-tenant SaaS |

> **Recommended for SingleCal**: **Approach A** (NextAuth.js) gives you full control, no third-party runtime dependency, and works perfectly with Next.js 15 App Router. If you want the absolute fastest path to a working demo, use **Approach B** (Composio).

---

## Approach A: NextAuth.js + Direct API Calls (Recommended)

This is the production-grade approach. You handle OAuth yourself via NextAuth.js (Auth.js v5), store tokens, and call Google/Microsoft APIs directly.

### Prerequisites

- Node.js 18+
- A Google Cloud account (free)
- A Microsoft Azure account (free)
- Your SingleCal project running locally

---

### Step 1: Install Dependencies

```bash
npm install next-auth@beta @auth/core
```

> NextAuth v5 (Auth.js) is the latest version designed for Next.js App Router.

---

### Step 2: Set Up Google Cloud Credentials

1. Go to [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (e.g., "SingleCal").
3. Navigate to **APIs & Services → Library** and enable:
   - **Google Calendar API**
   - **Google Tasks API**
4. Navigate to **APIs & Services → Credentials**.
5. Click **Create Credentials → OAuth 2.0 Client ID**.
6. Set application type to **Web application**.
7. Add these redirect URIs:
   ```
   http://localhost:3000/api/auth/callback/google
   ```
8. Copy the **Client ID** and **Client Secret**.

---

### Step 3: Set Up Microsoft Azure / Entra ID Credentials

1. Go to [Azure Portal → App registrations](https://portal.azure.com/#blade/Microsoft_AAD_RegisteredApps/ApplicationsListBlade).
2. Click **New registration**.
   - Name: "SingleCal"
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**
   - Redirect URI: `http://localhost:3000/api/auth/callback/microsoft-entra-id` (Web)
3. After creation, copy the **Application (client) ID**.
4. Go to **Certificates & secrets → New client secret**. Copy the secret value.
5. Go to **API permissions → Add a permission → Microsoft Graph**:
   - `User.Read`
   - `Calendars.Read`
   - `Tasks.Read`
   - `offline_access`
6. Click **Grant admin consent** (if you are the admin).
7. Note the **Tenant ID** from the Overview page. Use `common` if you want to support personal + work accounts.

---

### Step 4: Create Environment Variables

Create a `.env.local` file in your project root:

```env
# NextAuth
AUTH_SECRET=run-`npx auth secret`-to-generate-this

# Google OAuth
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret

# Microsoft OAuth
MICROSOFT_CLIENT_ID=your-azure-client-id
MICROSOFT_CLIENT_SECRET=your-azure-client-secret
MICROSOFT_TENANT_ID=common
```

Generate the `AUTH_SECRET` by running:

```bash
npx auth secret
```

---

### Step 5: Create the Auth Configuration

Create `auth.ts` in the project root:

```typescript
// auth.ts
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";

export const { auth, handlers, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: {
        params: {
          scope: [
            "openid",
            "email",
            "profile",
            "https://www.googleapis.com/auth/calendar.readonly",
            "https://www.googleapis.com/auth/calendar.events",
            "https://www.googleapis.com/auth/tasks.readonly",
            "https://www.googleapis.com/auth/tasks",
          ].join(" "),
          access_type: "offline",
          prompt: "consent",
        },
      },
    }),
    MicrosoftEntraID({
      clientId: process.env.MICROSOFT_CLIENT_ID,
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
      tenantId: process.env.MICROSOFT_TENANT_ID,
      authorization: {
        params: {
          scope: [
            "openid",
            "profile",
            "email",
            "User.Read",
            "Calendars.Read",
            "Calendars.ReadWrite",
            "Tasks.Read",
            "Tasks.ReadWrite",
            "offline_access",
          ].join(" "),
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token;
        token.refreshToken = account.refresh_token;
        token.provider = account.provider;
        token.expiresAt = account.expires_at;
        token.email = account.email ?? token.email;
      }
      return token;
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken as string;
      session.provider = token.provider as string;
      return session;
    },
  },
});
```

---

### Step 6: Create the Auth Route Handler

Create `app/api/auth/[...nextauth]/route.ts`:

```typescript
import { handlers } from "@/auth";
export const { GET, POST } = handlers;
```

---

### Step 7: Extend TypeScript Types

Create `types/next-auth.d.ts`:

```typescript
import "next-auth";

declare module "next-auth" {
  interface Session {
    accessToken?: string;
    provider?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    accessToken?: string;
    refreshToken?: string;
    provider?: string;
    expiresAt?: number;
  }
}
```

---

### Step 8: Create API Routes for Fetching Real Data

#### Google Calendar Events — `app/api/google/calendar/route.ts`

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const now = new Date();
  const timeMin = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7).toISOString();
  const timeMax = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30).toISOString();

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?` +
    `timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime`,
    { headers: { Authorization: `Bearer ${session.accessToken}` } }
  );

  const data = await res.json();
  return NextResponse.json(data);
}
```

#### Google Tasks — `app/api/google/tasks/route.ts`

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // First, get all task lists
  const listsRes = await fetch(
    "https://tasks.googleapis.com/tasks/v1/users/@me/lists",
    { headers: { Authorization: `Bearer ${session.accessToken}` } }
  );
  const listsData = await listsRes.json();

  // Then fetch tasks from each list
  const allTasks = [];
  for (const list of listsData.items ?? []) {
    const tasksRes = await fetch(
      `https://tasks.googleapis.com/tasks/v1/lists/${list.id}/tasks?showCompleted=true`,
      { headers: { Authorization: `Bearer ${session.accessToken}` } }
    );
    const tasksData = await tasksRes.json();
    allTasks.push(...(tasksData.items ?? []).map((t: any) => ({ ...t, listName: list.title })));
  }

  return NextResponse.json({ tasks: allTasks });
}
```

#### Microsoft Calendar — `app/api/microsoft/calendar/route.ts`

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const now = new Date();
  const startDateTime = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7).toISOString();
  const endDateTime = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30).toISOString();

  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/calendarview?` +
    `startDateTime=${startDateTime}&endDateTime=${endDateTime}&$orderby=start/dateTime`,
    { headers: { Authorization: `Bearer ${session.accessToken}` } }
  );

  const data = await res.json();
  return NextResponse.json(data);
}
```

#### Microsoft To Do — `app/api/microsoft/tasks/route.ts`

```typescript
import { auth } from "@/auth";
import { NextResponse } from "next/server";

export async function GET() {
  const session = await auth();
  if (!session?.accessToken) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // Get all task lists
  const listsRes = await fetch(
    "https://graph.microsoft.com/v1.0/me/todo/lists",
    { headers: { Authorization: `Bearer ${session.accessToken}` } }
  );
  const listsData = await listsRes.json();

  const allTasks = [];
  for (const list of listsData.value ?? []) {
    const tasksRes = await fetch(
      `https://graph.microsoft.com/v1.0/me/todo/lists/${list.id}/tasks`,
      { headers: { Authorization: `Bearer ${session.accessToken}` } }
    );
    const tasksData = await tasksRes.json();
    allTasks.push(...(tasksData.value ?? []).map((t: any) => ({ ...t, listName: list.displayName })));
  }

  return NextResponse.json({ tasks: allTasks });
}
```

---

### Step 9: Create a Data Transformer

Create `lib/transform.ts` to normalize API responses into your `UnifiedItem` format:

```typescript
import type { UnifiedItem } from "./types";

export function transformGoogleEvents(events: any[], accountId: string): UnifiedItem[] {
  return (events ?? []).map((event) => ({
    id: event.id,
    accountId,
    provider: "google" as const,
    kind: "event" as const,
    title: event.summary ?? "Untitled Event",
    notes: event.description ?? "",
    startsAt: event.start?.dateTime ?? event.start?.date,
    endsAt: event.end?.dateTime ?? event.end?.date,
    location: event.location,
    status: event.status === "cancelled" ? "completed" : "scheduled",
  }));
}

export function transformGoogleTasks(tasks: any[], accountId: string): UnifiedItem[] {
  return (tasks ?? []).map((task) => ({
    id: task.id,
    accountId,
    provider: "google" as const,
    kind: "task" as const,
    title: task.title ?? "Untitled Task",
    notes: task.notes ?? "",
    dueAt: task.due,
    completedAt: task.completed,
    status: task.status === "completed" ? "completed" : "pending",
  }));
}

export function transformMicrosoftEvents(events: any[], accountId: string): UnifiedItem[] {
  return (events ?? []).map((event) => ({
    id: event.id,
    accountId,
    provider: "microsoft" as const,
    kind: "event" as const,
    title: event.subject ?? "Untitled Event",
    notes: event.bodyPreview ?? "",
    startsAt: event.start?.dateTime ? new Date(event.start.dateTime + "Z").toISOString() : undefined,
    endsAt: event.end?.dateTime ? new Date(event.end.dateTime + "Z").toISOString() : undefined,
    location: event.location?.displayName,
    status: event.isCancelled ? "completed" : "scheduled",
  }));
}

export function transformMicrosoftTasks(tasks: any[], accountId: string): UnifiedItem[] {
  return (tasks ?? []).map((task) => ({
    id: task.id,
    accountId,
    provider: "microsoft" as const,
    kind: "task" as const,
    title: task.title ?? "Untitled Task",
    notes: task.body?.content ?? "",
    dueAt: task.dueDateTime?.dateTime
      ? new Date(task.dueDateTime.dateTime + "Z").toISOString()
      : undefined,
    completedAt: task.completedDateTime?.dateTime
      ? new Date(task.completedDateTime.dateTime + "Z").toISOString()
      : undefined,
    status: task.status === "completed" ? "completed" : "pending",
  }));
}
```

---

### Step 10: Wire It Into Your Settings View

Update the Settings view so that clicking "Connect" for Google or Microsoft triggers a `signIn()` call:

```typescript
import { signIn } from "next-auth/react";

// In your SettingsView component:
<button onClick={() => signIn("google")}>Connect Google Account</button>
<button onClick={() => signIn("microsoft-entra-id")}>Connect Microsoft Account</button>
```

Then in your `ProductivityHub`, fetch real data on mount:

```typescript
useEffect(() => {
  async function fetchData() {
    const [googleCal, googleTasks, msCal, msTasks] = await Promise.allSettled([
      fetch("/api/google/calendar").then(r => r.json()),
      fetch("/api/google/tasks").then(r => r.json()),
      fetch("/api/microsoft/calendar").then(r => r.json()),
      fetch("/api/microsoft/tasks").then(r => r.json()),
    ]);
    // Transform and merge into items state
  }
  fetchData();
}, []);
```

---

### Step 11: Token Refresh (Important for Production)

Access tokens expire (Google: 1 hour, Microsoft: 1 hour). You need to refresh them. Add this to your `jwt` callback in `auth.ts`:

```typescript
async jwt({ token, account }) {
  if (account) {
    token.accessToken = account.access_token;
    token.refreshToken = account.refresh_token;
    token.expiresAt = account.expires_at;
    token.provider = account.provider;
    return token;
  }

  // Return token if not expired
  if (Date.now() < (token.expiresAt as number) * 1000) {
    return token;
  }

  // Token expired — refresh it
  if (token.provider === "google") {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        refresh_token: token.refreshToken as string,
        grant_type: "refresh_token",
      }),
    });
    const data = await res.json();
    token.accessToken = data.access_token;
    token.expiresAt = Math.floor(Date.now() / 1000) + data.expires_in;
  }

  if (token.provider === "microsoft-entra-id") {
    const res = await fetch(
      `https://login.microsoftonline.com/${process.env.MICROSOFT_TENANT_ID}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: process.env.MICROSOFT_CLIENT_ID!,
          client_secret: process.env.MICROSOFT_CLIENT_SECRET!,
          refresh_token: token.refreshToken as string,
          grant_type: "refresh_token",
          scope: "openid profile email User.Read Calendars.Read Tasks.Read offline_access",
        }),
      }
    );
    const data = await res.json();
    token.accessToken = data.access_token;
    token.expiresAt = Math.floor(Date.now() / 1000) + data.expires_in;
  }

  return token;
},
```

---

### Full File Structure After Integration

```
d:\Projects\SingleCal\
├── auth.ts                              ← NextAuth config
├── .env.local                           ← Secrets (never commit)
├── types/
│   └── next-auth.d.ts                   ← Extended session types
├── app/
│   ├── api/
│   │   ├── auth/[...nextauth]/route.ts  ← Auth handler
│   │   ├── google/
│   │   │   ├── calendar/route.ts        ← Google Calendar API
│   │   │   └── tasks/route.ts           ← Google Tasks API
│   │   └── microsoft/
│   │       ├── calendar/route.ts        ← Outlook Calendar API
│   │       └── tasks/route.ts           ← Microsoft To Do API
│   ├── layout.tsx
│   ├── page.tsx
│   └── globals.css
├── lib/
│   ├── transform.ts                     ← Normalizes API → UnifiedItem
│   ├── types.ts
│   ├── providers.ts
│   └── mock-data.ts                     ← Keep as fallback
└── components/
    ├── productivity-hub.tsx
    ├── calendar-views.tsx
    └── settings-view.tsx
```

---

---

## Approach B: Composio (Managed — Fastest Path)

Composio handles all OAuth flows, token refresh, and provides a unified SDK. You don't need to register apps in Google Cloud or Azure yourself — Composio provides default credentials.

### Step 1: Sign Up & Get API Key

1. Go to [composio.dev](https://composio.dev) and sign up.
2. From the dashboard, copy your **API Key**.

### Step 2: Install SDK

```bash
npm install composio-core
```

### Step 3: Set Environment Variable

```env
COMPOSIO_API_KEY=your-composio-api-key
```

### Step 4: Initiate Connection

```typescript
import { Composio } from "composio-core";

const composio = new Composio({ apiKey: process.env.COMPOSIO_API_KEY });

// Initiate Google Calendar connection for a user
const connection = await composio.connectedAccounts.initiate({
  integrationId: "google-calendar",
  entityId: "user-123",             // Your internal user ID
  redirectUrl: "http://localhost:3000/settings",
});

// Redirect user to connection.redirectUrl for OAuth
```

### Step 5: Fetch Data

```typescript
const connectedAccount = await composio.connectedAccounts.get({
  connectedAccountId: "...",
});

// Execute an action
const events = await composio.actions.execute({
  actionName: "GOOGLECALENDAR_LIST_EVENTS",
  connectedAccountId: connectedAccount.id,
  input: {
    calendarId: "primary",
    timeMin: new Date().toISOString(),
  },
});
```

### Trade-offs

| Pros | Cons |
|---|---|
| No Google Cloud / Azure setup needed | Runtime dependency on Composio servers |
| Handles token refresh automatically | Free tier has usage limits |
| Works with 200+ integrations | Less control over OAuth scopes |
| Great for rapid prototyping | Data flows through their servers |

---

---

## Approach C: Nango (Open Source)

Nango is an open-source integration platform. You can self-host it or use their cloud. It handles OAuth and provides a TypeScript SDK.

### Step 1: Sign Up or Self-Host

- **Cloud**: Sign up at [nango.dev](https://nango.dev)
- **Self-host**: `docker compose up` from their [GitHub repo](https://github.com/NangoHQ/nango)

### Step 2: Configure Integrations in Nango Dashboard

1. Add a **Google Calendar** integration with your Google OAuth credentials.
2. Add a **Microsoft Calendar** integration with your Azure credentials.
3. Nango gives you a **Connection ID** per user per integration.

### Step 3: Install SDK

```bash
npm install @nangohq/node
```

### Step 4: Trigger OAuth from Your App

```typescript
import Nango from "@nangohq/node";

const nango = new Nango({ secretKey: process.env.NANGO_SECRET_KEY });

// Frontend: use Nango's frontend SDK to open OAuth popup
// Backend: use the connection to fetch data
const records = await nango.listRecords({
  providerConfigKey: "google-calendar",
  connectionId: "user-123",
  model: "CalendarEvent",
});
```

### Trade-offs

| Pros | Cons |
|---|---|
| Open source, self-hostable | Still need Google/Azure credentials |
| Handles token refresh | More moving parts than direct approach |
| Great for multi-tenant SaaS | Extra infrastructure to maintain |
| Write custom sync scripts in TS | Learning curve for Nango concepts |

---

---

## Which Approach Should You Choose?

```
Want full control & no third-party runtime?
  → Approach A (NextAuth.js + Direct APIs)

Want the fastest possible demo with minimal setup?
  → Approach B (Composio)

Building a multi-tenant SaaS and want open-source infra?
  → Approach C (Nango)
```

---

## Common Gotchas

1. **Google only gives a refresh token on first consent.** Always use `prompt: "consent"` and `access_type: "offline"` in your Google provider config.

2. **Microsoft personal accounts require `common` tenant.** Set `MICROSOFT_TENANT_ID=common` to support both personal (outlook.com) and work/school accounts.

3. **Scopes must be exact.** If you request `Calendars.Read` but try to write, you'll get a 403. Plan your scopes carefully.

4. **CORS won't work for direct API calls from the browser.** Always proxy through your Next.js API routes (`/api/google/calendar`, etc.).

5. **Multiple accounts per provider.** NextAuth's default behavior is one session = one provider. To support multiple Google accounts simultaneously, you'll need a custom database adapter (e.g., Prisma + `@auth/prisma-adapter`) to store multiple tokens per user.

6. **Rate limits.** Google Calendar API: 1M queries/day (generous). Microsoft Graph: 10,000 requests per 10 minutes per app. You're unlikely to hit these in development.

---

## Next Steps After Connecting

Once you have real data flowing:

1. **Replace `createMockItems()`** in `productivity-hub.tsx` with a `useEffect` that calls your API routes and transforms responses using `lib/transform.ts`.
2. **Update the Settings view** to show real connection status and trigger `signIn("google")` / `signIn("microsoft-entra-id")`.
3. **Add write operations** — create events, complete tasks, etc. by making POST/PATCH requests to the same APIs.
4. **Add a database** (Prisma + SQLite/Postgres) to persist user preferences and cache calendar data for faster loads.
