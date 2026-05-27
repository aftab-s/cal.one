"use client";

import type { ReactNode } from "react";
import { Fragment, useCallback, useEffect, useDeferredValue, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  addDays,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isWithinInterval,
  parseISO,
  startOfDay,
  startOfWeek
} from "date-fns";
import { createMockAccounts, createMockItems } from "@/lib/mock-data";
import { providerMeta } from "@/lib/providers";
import { CalendarViews } from "./calendar-views";
import { SettingsView } from "./settings-view";
import type {
  ConnectedAccount,
  DashboardView,
  ItemKind,
  ItemStatus,
  ServiceType,
  ThemeMode,
  UnifiedItem
} from "@/lib/types";

/* ─── Types ─── */

type StatusFilter = "all" | ItemStatus;
type AccountFilter = "all" | string;

interface EditorDraft {
  title: string;
  notes: string;
  kind: ItemKind;
  accountId: string;
  startsAt: string;
  endsAt: string;
  dueAt: string;
  reminderAt: string;
  location: string;
}

const themeStorageKey = "cal.one-theme";
const fast = { duration: 0.12, ease: "easeOut" as const };

/* ─── Helpers ─── */

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function toInputValue(value?: string) {
  if (!value) return "";
  const date = parseISO(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

function fromInputValue(value: string) {
  return value ? new Date(value).toISOString() : "";
}

function getItemMoment(item: UnifiedItem) {
  return item.kind === "event" ? item.startsAt ?? item.endsAt ?? "" : item.dueAt ?? "";
}

function getReminderMoment(item: UnifiedItem) {
  return item.reminderAt ? parseISO(item.reminderAt) : null;
}

function resolveStatus(item: UnifiedItem) {
  if (item.status === "completed") return "completed";
  if (item.kind === "task" && item.dueAt) {
    if (isBefore(parseISO(item.dueAt), new Date())) return "overdue";
  }
  return item.status;
}

function createDraft(accounts: ConnectedAccount[], kind: ItemKind, base = new Date()): EditorDraft {
  const eligibleAccount = accounts.find(
    (a) => a.connected && a.services.includes(kind === "event" ? "calendar" : "task")
  );
  const startsAt = new Date(base);
  startsAt.setMinutes(0, 0, 0);
  startsAt.setHours(startsAt.getHours() + 1);
  const endsAt = new Date(startsAt);
  endsAt.setHours(startsAt.getHours() + 1);

  return {
    title: "",
    notes: "",
    kind,
    accountId: eligibleAccount?.id ?? "",
    startsAt: toInputValue(startsAt.toISOString()),
    endsAt: toInputValue(endsAt.toISOString()),
    dueAt: toInputValue(startsAt.toISOString()),
    reminderAt: "",
    location: ""
  };
}

function createDraftFromItem(item: UnifiedItem): EditorDraft {
  return {
    title: item.title,
    notes: item.notes,
    kind: item.kind,
    accountId: item.accountId,
    startsAt: toInputValue(item.startsAt),
    endsAt: toInputValue(item.endsAt),
    dueAt: toInputValue(item.dueAt),
    reminderAt: toInputValue(item.reminderAt),
    location: item.location ?? ""
  };
}

/* ─── Icons (inline SVG) ─── */

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="5" />
      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

/* ════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ════════════════════════════════════════════════════════════════════ */

export function ProductivityHub() {
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [items, setItems] = useState<UnifiedItem[]>([]);
  const [view, setView] = useState<DashboardView>("today");
  const [accountFilter, setAccountFilter] = useState<AccountFilter>("all");
  const [providerFilter, setProviderFilter] = useState<"all" | "google" | "microsoft">("all");
  const [kindFilter, setKindFilter] = useState<"all" | ItemKind>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedDate, setSelectedDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditorDraft>(() => createDraft([], "task"));
  const [isPending, startTransition] = useTransition();
  const [syncing, setSyncing] = useState(false);
  const [creating, setCreating] = useState(false);

  const deferredQuery = useDeferredValue(query);
  const connectedAccounts = accounts.filter((a) => a.connected);
  const connectedAccountIds = new Set(connectedAccounts.map((a) => a.id));
  const selectedDay = parseISO(`${selectedDate}T00:00`);
  const weekStart = startOfWeek(selectedDay, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(selectedDay, { weekStartsOn: 1 });

  /* ─── Load accounts and check callbacks on mount ─── */
  useEffect(() => {
    const savedAccounts = window.localStorage.getItem("cal.one-accounts");
    let currentAccounts: ConnectedAccount[] = [];
    if (savedAccounts) {
      try {
        currentAccounts = JSON.parse(savedAccounts);
      } catch (e) {
        console.error("Failed to parse saved accounts:", e);
      }
    }

    const url = new URL(window.location.href);
    const connected = url.searchParams.get("connected");
    const email = url.searchParams.get("email");
    const provider = url.searchParams.get("provider");
    const servicesStr = url.searchParams.get("services");
    const label = url.searchParams.get("label");
    const viewParam = url.searchParams.get("view");

    if (connected === "true" && email && provider && servicesStr) {
      const services = servicesStr.split(",") as ServiceType[];
      const brandColors = {
        google: "#1A73E8",
        microsoft: "#0078D4"
      };

      const newAcc: ConnectedAccount = {
        id: `acc-${Date.now()}`,
        provider: provider as any,
        label: label || (provider === "google" ? "Google Account" : "Microsoft Account"),
        email: email,
        services,
        connected: true,
        color: brandColors[provider as keyof typeof brandColors] || "#7C3AED"
      };

      const exists = currentAccounts.some((a) => a.email === email && a.provider === provider);
      if (!exists) {
        currentAccounts = [...currentAccounts, newAcc];
        window.localStorage.setItem("cal.one-accounts", JSON.stringify(currentAccounts));
      }

      url.searchParams.delete("connected");
      url.searchParams.delete("email");
      url.searchParams.delete("provider");
      url.searchParams.delete("services");
      url.searchParams.delete("label");
      window.history.replaceState({}, "", url.pathname + url.search);
    }

    setAccounts(currentAccounts);
    if (viewParam) {
      setView(viewParam as any);
    }
  }, []);

  /* ─── Save accounts when updated ─── */
  useEffect(() => {
    if (accounts.length > 0) {
      window.localStorage.setItem("cal.one-accounts", JSON.stringify(accounts));
    }
  }, [accounts]);

  /* ─── Sync items ─── */
  const syncRealData = useCallback(async (activeAccounts: ConnectedAccount[]) => {
    if (activeAccounts.length === 0) {
      setItems(createMockItems());
      return;
    }
    setSyncing(true);
    try {
      const response = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accounts: activeAccounts })
      });
      const data = await response.json();
      if (response.ok && data.items) {
        setItems(data.items);
      }
    } catch (err) {
      console.error("Failed to sync items:", err);
    } finally {
      setSyncing(false);
    }
  }, []);

  // Only re-sync when the connected accounts fingerprint changes (not every render)
  const syncFingerprintRef = useRef("");
  useEffect(() => {
    const connected = accounts.filter((a) => a.connected);
    const fingerprint = JSON.stringify(connected.map((a) => ({ id: a.id, email: a.email, services: a.services })));
    if (fingerprint === syncFingerprintRef.current) return;
    syncFingerprintRef.current = fingerprint;
    if (connected.length > 0) {
      syncRealData(connected);
    } else {
      setItems(createMockItems());
    }
  }, [accounts, syncRealData]);

  /* ─── Theme persistence ─── */
  useEffect(() => {
    const stored = window.localStorage.getItem(themeStorageKey) as ThemeMode | null;
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    setTheme(stored ?? (prefersDark ? "dark" : "light"));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(themeStorageKey, theme);
  }, [theme]);

  /* ─── Filter safety ─── */
  useEffect(() => {
    if (accountFilter !== "all" && !accounts.some((a) => a.id === accountFilter && a.connected)) {
      setAccountFilter("all");
    }
  }, [accountFilter, accounts]);

  useEffect(() => {
    if (!editorOpen) return;
    const eligible = accounts.filter(
      (a) => a.connected && a.services.includes(draft.kind === "event" ? "calendar" : "task")
    );
    if (eligible.length === 0 && draft.accountId) {
      setDraft((c) => ({ ...c, accountId: "" }));
      return;
    }
    if (eligible.length > 0 && !eligible.some((a) => a.id === draft.accountId)) {
      setDraft((c) => ({ ...c, accountId: eligible[0].id }));
    }
  }, [accounts, draft.accountId, draft.kind, editorOpen]);

  /* ─── Filtering logic ─── */
  const visibleItems = items
    .filter((item) => connectedAccountIds.has(item.accountId))
    .filter((item) => {
      if (providerFilter !== "all" && item.provider !== providerFilter) return false;
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      if (accountFilter !== "all" && item.accountId !== accountFilter) return false;
      const resolved = resolveStatus(item);
      if (statusFilter !== "all" && resolved !== statusFilter) return false;
      const haystack = `${item.title} ${item.notes} ${item.location ?? ""} ${providerMeta[item.provider].label}`.toLowerCase();
      if (deferredQuery && !haystack.includes(deferredQuery.toLowerCase())) return false;
      const momentValue = getItemMoment(item);
      if (!momentValue) return false;
      const moment = parseISO(momentValue);
      if (view === "today") {
        return item.kind === "task"
          ? isSameDay(moment, selectedDay) || resolveStatus(item) === "overdue"
          : isSameDay(moment, selectedDay);
      }
      if (view === "week") {
        return isWithinInterval(moment, { start: weekStart, end: weekEnd }) || resolveStatus(item) === "overdue";
      }
      if (view === "agenda") {
        return isAfter(moment, startOfDay(addDays(selectedDay, -1))) || resolveStatus(item) === "overdue";
      }
      return true;
    })
    .sort((a, b) => getItemMoment(a).localeCompare(getItemMoment(b)));

  const todayItems = visibleItems.filter((item) => {
    const m = parseISO(getItemMoment(item));
    return isSameDay(m, selectedDay) || resolveStatus(item) === "overdue";
  });
  const eventCount = todayItems.filter((i) => i.kind === "event").length;
  const openTaskCount = visibleItems.filter((i) => i.kind === "task" && resolveStatus(i) !== "completed").length;
  const overdueCount = visibleItems.filter((i) => resolveStatus(i) === "overdue").length;
  const nextReminder = visibleItems
    .filter((i) => getReminderMoment(i) && isAfter(getReminderMoment(i)!, new Date()))
    .sort((a, b) => getReminderMoment(a)!.getTime() - getReminderMoment(b)!.getTime())[0];

  const overdueItems = visibleItems.filter((i) => resolveStatus(i) === "overdue");
  const upcomingItems = visibleItems.filter((i) => resolveStatus(i) !== "completed").slice(0, 5);
  const availableDraftAccounts = accounts.filter(
    (a) => a.connected && a.services.includes(draft.kind === "event" ? "calendar" : "task")
  );

  /* ─── Actions ─── */
  function openNewItem(kind: ItemKind) {
    setEditingId(null);
    setDraft(createDraft(accounts, kind));
    setEditorOpen(true);
  }

  function openEditItem(item: UnifiedItem) {
    setEditingId(item.id);
    setDraft(createDraftFromItem(item));
    setEditorOpen(true);
  }

  function closeEditor() {
    setEditorOpen(false);
    setEditingId(null);
  }

  async function saveItem() {
    if (!draft.title.trim() || !draft.accountId) return;
    const account = accounts.find((a) => a.id === draft.accountId);
    const currentItem = editingId ? items.find((i) => i.id === editingId) : null;
    if (!account) return;

    const tempId = globalThis.crypto?.randomUUID?.() ?? `item-${Date.now()}`;

    const nextItem: UnifiedItem = {
      id: editingId ?? tempId,
      accountId: draft.accountId,
      provider: account.provider,
      kind: draft.kind,
      title: draft.title.trim(),
      notes: draft.notes.trim(),
      startsAt: draft.kind === "event" ? fromInputValue(draft.startsAt) : undefined,
      endsAt: draft.kind === "event" ? fromInputValue(draft.endsAt) : undefined,
      dueAt: draft.kind === "task" ? fromInputValue(draft.dueAt) : undefined,
      reminderAt: draft.reminderAt ? fromInputValue(draft.reminderAt) : undefined,
      location: draft.kind === "event" && draft.location.trim() ? draft.location.trim() : undefined,
      completedAt: currentItem?.kind === "task" && currentItem.status === "completed" ? currentItem.completedAt : null,
      status:
        currentItem?.kind === "task" && currentItem.status === "completed" && draft.kind === "task"
          ? "completed"
          : draft.kind === "event"
            ? "scheduled"
            : "pending"
    };

    if (editingId) {
      // Edits are local-only for now
      startTransition(() => {
        setItems((cur) => cur.map((i) => (i.id === editingId ? { ...i, ...nextItem } : i)));
        closeEditor();
      });
      return;
    }

    // Optimistic insert
    startTransition(() => {
      setItems((cur) => [nextItem, ...cur]);
      closeEditor();
    });

    // Only call API if account is actually connected (has email)
    if (!account.email) return;

    setCreating(true);
    try {
      const response = await fetch("/api/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: account.id,
          provider: account.provider,
          kind: draft.kind,
          email: account.email,
          title: draft.title.trim(),
          notes: draft.notes.trim(),
          startsAt: draft.kind === "event" ? fromInputValue(draft.startsAt) : undefined,
          endsAt: draft.kind === "event" ? fromInputValue(draft.endsAt) : undefined,
          dueAt: draft.kind === "task" ? fromInputValue(draft.dueAt) : undefined,
          location: draft.kind === "event" && draft.location.trim() ? draft.location.trim() : undefined
        })
      });

      const data = await response.json();

      if (response.ok && data.success && data.item) {
        // Replace the optimistic item with the real server item (gets real ID)
        setItems((cur) => cur.map((i) => (i.id === tempId ? { ...data.item } : i)));
      } else if (data.code === "TOOL_NOT_FOUND") {
        console.warn("[Create Warning]", data.error);
        // Keep the optimistic item — it was already added
      } else {
        console.error("[Create Error]", data.error);
        // Rollback the optimistic insert on hard failure
        setItems((cur) => cur.filter((i) => i.id !== tempId));
      }
    } catch (err) {
      console.error("[Create Network Error]", err);
      setItems((cur) => cur.filter((i) => i.id !== tempId));
    } finally {
      setCreating(false);
    }
  }

  function completeItem(id: string) {
    startTransition(() => {
      setItems((cur) =>
        cur.map((i) =>
          i.id === id ? { ...i, status: "completed", completedAt: new Date().toISOString() } : i
        )
      );
    });
  }

  function rescheduleItem(id: string) {
    startTransition(() => {
      setItems((cur) =>
        cur.map((item) => {
          if (item.id !== id) return item;
          if (item.kind === "event" && item.startsAt && item.endsAt) {
            return {
              ...item,
              startsAt: addDays(parseISO(item.startsAt), 1).toISOString(),
              endsAt: addDays(parseISO(item.endsAt), 1).toISOString(),
              reminderAt: item.reminderAt ? addDays(parseISO(item.reminderAt), 1).toISOString() : undefined
            };
          }
          if (item.kind === "task" && item.dueAt) {
            return {
              ...item,
              dueAt: addDays(parseISO(item.dueAt), 1).toISOString(),
              reminderAt: item.reminderAt ? addDays(parseISO(item.reminderAt), 1).toISOString() : undefined,
              status: "pending"
            };
          }
          return item;
        })
      );
    });
  }

  function deleteItem(id: string) {
    startTransition(() => {
      setItems((cur) => cur.filter((i) => i.id !== id));
    });
  }

  function toggleConnection(id: string) {
    startTransition(() => {
      setAccounts((cur) =>
        cur.map((a) => (a.id === id ? { ...a, connected: !a.connected } : a))
      );
    });
  }

  const saveDisabled =
    !draft.title.trim() ||
    !draft.accountId ||
    (draft.kind === "event"
      ? !draft.startsAt || !draft.endsAt || new Date(draft.endsAt) <= new Date(draft.startsAt)
      : !draft.dueAt);

  /* ════════════════════════════════════════════════════
     RENDER
     ════════════════════════════════════════════════════ */

  return (
    <div className="min-h-screen bg-canvas text-text">
      {/* ── Top bar ── */}
      <motion.header
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={fast}
        className="sticky top-0 z-20 border-b border-rule bg-surface"
      >
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-5 py-3 lg:px-8">
          <div className="flex items-center gap-6">
            <h1 className="font-mono text-sm font-bold tracking-[0.12em] uppercase">cal.one</h1>
            <span className="hidden text-sm text-text-secondary sm:block">
              {format(selectedDay, "EEEE, MMMM d, yyyy")}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className="flex h-8 w-8 items-center justify-center rounded-[3px] border border-rule text-text-secondary transition-colors hover:bg-elevated hover:text-text"
              aria-label="Toggle theme"
            >
              {theme === "light" ? <MoonIcon /> : <SunIcon />}
            </button>
            <button
              type="button"
              onClick={() => openNewItem("task")}
              className="flex items-center gap-1.5 rounded-[3px] bg-text px-3 py-1.5 text-sm font-medium text-canvas transition-opacity hover:opacity-80"
            >
              <PlusIcon /> Task
            </button>
            <button
              type="button"
              onClick={() => openNewItem("event")}
              className="flex items-center gap-1.5 rounded-[3px] border border-rule px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-elevated"
            >
              <PlusIcon /> Event
            </button>
          </div>
        </div>
      </motion.header>

      {/* ── Main grid ── */}
      <div className="mx-auto max-w-[1440px] px-5 py-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-[240px_1fr]">

          {/* ════ LEFT SIDEBAR ════ */}
          <motion.aside
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ ...fast, delay: 0.04 }}
            className="space-y-6"
          >
            {/* Accounts */}
            <section>
              <SectionLabel>Connected accounts</SectionLabel>
              <div className="mt-3 space-y-0 border border-rule">
                {accounts.map((account, idx) => (
                  <div
                    key={account.id}
                    onClick={() => setAccountFilter((c) => (c === account.id ? "all" : account.id))}
                    className={cn(
                      "px-4 py-2.5 transition-colors cursor-pointer hover:bg-elevated/40 flex items-center justify-between gap-2",
                      idx > 0 && "border-t border-rule",
                      accountFilter === account.id && "bg-accent-bg"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] font-mono text-[9px] font-bold text-white"
                        style={{ backgroundColor: account.color }}
                      >
                        {account.provider === "google" ? "G" : "M"}
                      </span>
                      <div className="min-w-0">
                        <p className={cn(
                          "truncate text-xs font-semibold",
                          accountFilter === account.id && "text-accent"
                        )}>
                          {account.label}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "h-1.5 w-1.5 shrink-0 rounded-full",
                        account.connected ? "bg-done" : "bg-danger"
                      )}
                      title={account.connected ? "Connected" : "Offline"}
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Filters */}
            <section>
              <SectionLabel>Filters</SectionLabel>
              <div className="mt-3 space-y-4">
                <div>
                  <label className="mono block text-text-secondary mb-1.5">Search</label>
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter items..."
                    className="field"
                  />
                </div>

                <div>
                  <label className="mono block text-text-secondary mb-1.5">Date</label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="field"
                  />
                </div>

                <div>
                  <label className="mono block text-text-secondary mb-1.5">Provider</label>
                  <SegmentedGroup>
                    {(["all", "google", "microsoft"] as const).map((v) => (
                      <SegmentedButton
                        key={v}
                        active={providerFilter === v}
                        onClick={() => setProviderFilter(v)}
                      >
                        {v === "all" ? "All" : providerMeta[v].label}
                      </SegmentedButton>
                    ))}
                  </SegmentedGroup>
                </div>

                <div>
                  <label className="mono block text-text-secondary mb-1.5">Type</label>
                  <SegmentedGroup>
                    {(["all", "event", "task"] as const).map((v) => (
                      <SegmentedButton
                        key={v}
                        active={kindFilter === v}
                        onClick={() => setKindFilter(v)}
                      >
                        {v === "all" ? "All" : v === "event" ? "Events" : "Tasks"}
                      </SegmentedButton>
                    ))}
                  </SegmentedGroup>
                </div>

                <div>
                  <label className="mono block text-text-secondary mb-1.5">Status</label>
                  <SegmentedGroup>
                    {(["all", "scheduled", "pending", "overdue", "completed"] as const).map((v) => (
                      <SegmentedButton
                        key={v}
                        active={statusFilter === v}
                        onClick={() => setStatusFilter(v)}
                      >
                        {v === "all" ? "Any" : v.charAt(0).toUpperCase() + v.slice(1)}
                      </SegmentedButton>
                    ))}
                  </SegmentedGroup>
                </div>
              </div>
            </section>

            {/* Integrations */}
            <section>
              <SectionLabel>Integrations</SectionLabel>
              <div className="mt-3 border border-rule">
                {Object.entries(providerMeta).map(([key, meta], idx) => {
                  const count = connectedAccounts.filter((a) => a.provider === key).length;
                  return (
                    <div
                      key={key}
                      className={cn("flex items-center justify-between px-3 py-2", idx > 0 && "border-t border-rule")}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{meta.label}</p>
                      </div>
                      <span className="mono text-[10px] text-text-secondary">{count} linked</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </motion.aside>

          {/* ════ CENTER ════ */}
          <section className="space-y-6 min-w-0">
            {/* Dashboard */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...fast, delay: 0.06 }}
            >
              {/* View tabs */}
              <div className="flex items-center justify-between border-b border-rule pb-3">
                <div className="flex items-baseline gap-4">
                  <h2 className="text-xl font-semibold tracking-tight">
                    {view === "today" && "Today"}
                    {view === "week" && "This week"}
                    {view === "agenda" && "Agenda"}
                    {view === "day" && "Day Grid"}
                    {view === "week-grid" && "Week Grid"}
                    {view === "month" && "Month Grid"}
                    {view === "settings" && "Settings"}
                  </h2>
                  <span className="hidden text-sm text-text-secondary sm:inline">
                    {view !== "settings" && format(selectedDay, "MMM d")}
                    {(view === "week" || view === "week-grid") && ` — ${format(weekEnd, "MMM d")}`}
                    {view === "month" && format(selectedDay, "MMMM yyyy")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(["today", "week", "agenda", "day", "week-grid", "month", "settings"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setView(v)}
                      className={cn(
                        "px-3 py-1 text-sm capitalize transition-colors rounded-[2px]",
                        view === v
                          ? "bg-text text-canvas font-medium"
                          : "text-text-secondary hover:text-text hover:bg-elevated"
                      )}
                    >
                      {v === "week-grid" ? "Week Grid" : v}
                    </button>
                  ))}
                </div>
              </div>

              {/* Items list / Calendar grids */}
              <div className="mt-4">
                {view === "settings" ? (
                  <SettingsView accounts={accounts} setAccounts={setAccounts} />
                ) : ["today", "week", "agenda"].includes(view) ? (
                  <AnimatePresence mode="popLayout">
                    {visibleItems.length === 0 ? (
                      <motion.div
                        key="empty"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="py-16 text-center"
                      >
                        <p className="text-lg font-medium text-text-secondary">No items</p>
                        <p className="mt-1 text-sm text-text-secondary">
                          Adjust filters or connect more accounts to see items here.
                        </p>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={view}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-0"
                      >
                        {visibleItems.map((item) => {
                          const account = accounts.find((a) => a.id === item.accountId);
                          return (
                            <ItemRow
                              key={item.id}
                              item={item}
                              status={resolveStatus(item)}
                              account={account}
                              onEdit={() => openEditItem(item)}
                              onDelete={() => deleteItem(item.id)}
                              onComplete={() => completeItem(item.id)}
                              onReschedule={() => rescheduleItem(item.id)}
                            />
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                ) : (
                  <CalendarViews
                    view={view}
                    selectedDate={selectedDate}
                    onSelectDate={setSelectedDate}
                    items={visibleItems}
                    accounts={accounts}
                    onEditItem={openEditItem}
                    onOpenNewItem={(kind, date) => {
                      setEditingId(null);
                      setDraft(createDraft(accounts, kind, date));
                      setEditorOpen(true);
                    }}
                  />
                )}
              </div>
            </motion.div>
          </section>


        </div>
      </div>

      {/* ════ EDITOR SLIDE-OVER ════ */}
      <AnimatePresence>
        {editorOpen && (
          <Fragment>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fast}
              onClick={closeEditor}
              className="fixed inset-0 z-30 bg-[rgba(0,0,0,0.4)]"
            />
            <motion.aside
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 40 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="fixed right-0 top-0 z-40 flex h-full w-full max-w-lg flex-col border-l border-rule bg-surface"
            >
              {/* Editor header */}
              <div className="flex items-center justify-between border-b border-rule px-6 py-4">
                <div>
                  <p className="mono text-text-secondary">
                    {editingId ? "Edit" : "Create"} · {draft.kind === "event" ? "Event" : "Task"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeEditor}
                  className="flex h-8 w-8 items-center justify-center rounded-[2px] text-text-secondary transition-colors hover:bg-elevated hover:text-text"
                >
                  <CloseIcon />
                </button>
              </div>

              {/* Editor form */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Type">
                    <select
                      value={draft.kind}
                      onChange={(e) =>
                        setDraft((c) => ({
                          ...c,
                          kind: e.target.value as ItemKind,
                          accountId:
                            accounts.find(
                              (a) =>
                                a.connected &&
                                a.services.includes(e.target.value === "event" ? "calendar" : "task")
                            )?.id ?? ""
                        }))
                      }
                      className="field"
                    >
                      <option value="event">Event</option>
                      <option value="task">Task</option>
                    </select>
                  </Field>
                  <Field label="Account">
                    <select
                      value={draft.accountId}
                      onChange={(e) => setDraft((c) => ({ ...c, accountId: e.target.value }))}
                      className="field"
                    >
                      {availableDraftAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <Field label="Title">
                  <input
                    value={draft.title}
                    onChange={(e) => setDraft((c) => ({ ...c, title: e.target.value }))}
                    placeholder="What needs to happen?"
                    className="field"
                    autoFocus
                  />
                </Field>

                <Field label="Notes">
                  <textarea
                    value={draft.notes}
                    onChange={(e) => setDraft((c) => ({ ...c, notes: e.target.value }))}
                    placeholder="Additional context"
                    rows={3}
                    className="field resize-none"
                  />
                </Field>

                {draft.kind === "event" ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Starts">
                      <input
                        type="datetime-local"
                        value={draft.startsAt}
                        onChange={(e) => setDraft((c) => ({ ...c, startsAt: e.target.value }))}
                        className="field"
                      />
                    </Field>
                    <Field label="Ends">
                      <input
                        type="datetime-local"
                        value={draft.endsAt}
                        onChange={(e) => setDraft((c) => ({ ...c, endsAt: e.target.value }))}
                        className="field"
                      />
                    </Field>
                  </div>
                ) : (
                  <Field label="Due">
                    <input
                      type="datetime-local"
                      value={draft.dueAt}
                      onChange={(e) => setDraft((c) => ({ ...c, dueAt: e.target.value }))}
                      className="field"
                    />
                  </Field>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Reminder">
                    <input
                      type="datetime-local"
                      value={draft.reminderAt}
                      onChange={(e) => setDraft((c) => ({ ...c, reminderAt: e.target.value }))}
                      className="field"
                    />
                  </Field>
                  <Field label="Location">
                    <input
                      value={draft.location}
                      onChange={(e) => setDraft((c) => ({ ...c, location: e.target.value }))}
                      placeholder="Optional"
                      disabled={draft.kind !== "event"}
                      className="field"
                    />
                  </Field>
                </div>
              </div>

              {/* Editor footer */}
              <div className="border-t border-rule px-6 py-4">
                {availableDraftAccounts.length === 0 && (
                  <p className="mb-3 text-sm text-danger">
                    Connect a matching account before creating this {draft.kind}.
                  </p>
                )}
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-text-secondary">
                    Changes apply immediately. Syncs to provider on integration.
                  </p>
                  <button
                    type="button"
                    onClick={saveItem}
                    disabled={!!saveDisabled || isPending || creating}
                    className="rounded-[3px] bg-accent px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {creating ? "Saving…" : editingId ? "Save" : "Create"}
                  </button>
                </div>
              </div>
            </motion.aside>
          </Fragment>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════
   SUB-COMPONENTS
   ════════════════════════════════════════════════════════════════════ */

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <h3 className="mono text-text-secondary">{children}</h3>
      <div className="flex-1 h-px bg-rule" />
    </div>
  );
}

function MetricCell({
  label,
  value,
  detail,
  borderLeft
}: {
  label: string;
  value: string;
  detail: string;
  borderLeft?: boolean;
}) {
  return (
    <div className={cn("px-5 py-4", borderLeft && "md:border-l md:border-rule")}>
      <p className="mono text-text-secondary">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight truncate">{value}</p>
      <p className="mt-1 text-sm text-text-secondary truncate">{detail}</p>
    </div>
  );
}

function SegmentedGroup({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-0.5">{children}</div>;
}

function SegmentedButton({
  active,
  onClick,
  children
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-2.5 py-1 text-xs font-medium rounded-[2px] transition-colors",
        active
          ? "bg-text text-canvas"
          : "text-text-secondary hover:text-text hover:bg-elevated"
      )}
    >
      {children}
    </button>
  );
}

function ItemRow({
  item,
  status,
  account,
  onEdit,
  onDelete,
  onComplete,
  onReschedule
}: {
  item: UnifiedItem;
  status: ItemStatus;
  account?: ConnectedAccount;
  onEdit: () => void;
  onDelete: () => void;
  onComplete: () => void;
  onReschedule: () => void;
}) {
  const moment = parseISO(getItemMoment(item));
  const provider = providerMeta[item.provider];

  const accentColor =
    status === "completed"
      ? "var(--done)"
      : status === "overdue"
        ? "var(--danger)"
        : provider.accent;

  const statusBg =
    status === "completed"
      ? "bg-done-bg text-done"
      : status === "overdue"
        ? "bg-danger-bg text-danger"
        : "bg-accent-bg text-accent";

  return (
    <motion.article
      layout
      className="group border-b border-rule transition-colors hover:bg-elevated"
      style={{ borderLeft: `3px solid ${accentColor}` }}
    >
      <div className="flex items-start justify-between gap-4 px-4 py-3.5 lg:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className={cn("mono px-1.5 py-0.5 rounded-[2px] text-[10px]", statusBg)}>
              {status}
            </span>
            <span className="mono text-text-secondary text-[10px]">{item.kind}</span>
            <span className="mono text-text-secondary text-[10px]">·</span>
            <span className="mono text-text-secondary text-[10px]">{provider.label}</span>
          </div>
          <h4 className={cn(
            "text-sm font-semibold tracking-tight",
            status === "completed" && "line-through text-text-secondary"
          )}>
            {item.title}
          </h4>
          {item.notes && (
            <p className="mt-0.5 text-sm text-text-secondary leading-snug line-clamp-1">{item.notes}</p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-text-secondary">
            <span className="font-mono">{format(moment, "h:mm a")}</span>
            {item.kind === "event" && item.endsAt && (
              <span className="font-mono">→ {format(parseISO(item.endsAt), "h:mm a")}</span>
            )}
            {item.location && <span>{item.location}</span>}
            {account && <span>{account.label}</span>}
          </div>
        </div>

        {/* Action links */}
        <div className="hidden shrink-0 items-center gap-1 text-xs text-text-secondary lg:flex opacity-0 group-hover:opacity-100 transition-opacity">
          <ActionLink onClick={onEdit}>Edit</ActionLink>
          {item.kind === "task" && status !== "completed" && (
            <ActionLink onClick={onComplete}>Done</ActionLink>
          )}
          {status !== "completed" && (
            <ActionLink onClick={onReschedule}>+1d</ActionLink>
          )}
          <ActionLink onClick={onDelete} danger>Del</ActionLink>
        </div>

        {/* Mobile actions */}
        <div className="flex shrink-0 items-center gap-1 text-xs text-text-secondary lg:hidden">
          <ActionLink onClick={onEdit}>Edit</ActionLink>
          {item.kind === "task" && status !== "completed" && (
            <ActionLink onClick={onComplete}>Done</ActionLink>
          )}
          {status !== "completed" && (
            <ActionLink onClick={onReschedule}>+1d</ActionLink>
          )}
          <ActionLink onClick={onDelete} danger>Del</ActionLink>
        </div>
      </div>
    </motion.article>
  );
}

function ActionLink({
  onClick,
  danger,
  children
}: {
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-[2px] px-2 py-1 transition-colors",
        danger
          ? "hover:bg-danger-bg hover:text-danger"
          : "hover:bg-elevated hover:text-text"
      )}
    >
      {children}
    </button>
  );
}

function CompactRow({
  item,
  borderTop,
  overdue
}: {
  item: UnifiedItem;
  borderTop?: boolean;
  overdue?: boolean;
}) {
  const moment = parseISO(getItemMoment(item));
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 px-4 py-2.5",
        borderTop && "border-t border-rule",
        overdue && "border-l-2 border-l-danger"
      )}
    >
      <div className="min-w-0">
        <p className="text-sm font-medium truncate">{item.title}</p>
        <p className="mono text-[10px] text-text-secondary mt-0.5">{providerMeta[item.provider].label}</p>
      </div>
      <span className="shrink-0 font-mono text-xs text-text-secondary">
        {format(moment, "MMM d, h:mm a")}
      </span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mono text-text-secondary mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}
