"use client";

import { useEffect, useRef } from "react";
import {
  addDays,
  addMonths,
  differenceInMinutes,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths
} from "date-fns";
import type { ConnectedAccount, DashboardView, ItemStatus, UnifiedItem } from "@/lib/types";
import { providerMeta } from "@/lib/providers";

interface CalendarViewsProps {
  view: DashboardView;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  items: UnifiedItem[];
  accounts: ConnectedAccount[];
  onEditItem: (item: UnifiedItem) => void;
  onOpenNewItem: (kind: "event" | "task", date?: Date) => void;
}

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function getItemMoment(item: UnifiedItem) {
  return item.kind === "event" ? item.startsAt ?? item.endsAt ?? "" : item.dueAt ?? "";
}

function resolveStatus(item: UnifiedItem) {
  if (item.status === "completed") return "completed";
  if (item.kind === "task" && item.dueAt) {
    if (parseISO(item.dueAt) < new Date()) return "overdue";
  }
  return item.status;
}

export function CalendarViews({
  view,
  selectedDate,
  onSelectDate,
  items,
  accounts,
  onEditItem,
  onOpenNewItem
}: CalendarViewsProps) {
  const baseDate = parseISO(`${selectedDate}T00:00`);

  if (view === "day") {
    return (
      <DayView
        date={baseDate}
        items={items}
        accounts={accounts}
        onEditItem={onEditItem}
        onOpenNewItem={onOpenNewItem}
      />
    );
  }

  if (view === "week-grid") {
    return (
      <WeekView
        date={baseDate}
        items={items}
        accounts={accounts}
        onEditItem={onEditItem}
        onOpenNewItem={onOpenNewItem}
      />
    );
  }

  if (view === "month") {
    return (
      <MonthView
        date={baseDate}
        items={items}
        accounts={accounts}
        onSelectDate={onSelectDate}
        onEditItem={onEditItem}
        onOpenNewItem={onOpenNewItem}
      />
    );
  }

  return null;
}

/* ──────────────────────────────────────────────────────────────────────
   DAY VIEW
   ────────────────────────────────────────────────────────────────────── */

const HOUR_HEIGHT = 64; // px

function DayView({
  date,
  items,
  accounts,
  onEditItem,
  onOpenNewItem
}: {
  date: Date;
  items: UnifiedItem[];
  accounts: ConnectedAccount[];
  onEditItem: (item: UnifiedItem) => void;
  onOpenNewItem: (kind: "event" | "task", date?: Date) => void;
}) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Scroll to 8:00 AM by default
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 7 * HOUR_HEIGHT;
    }
  }, [date]);

  // Filter items for this specific day
  const dayItems = items.filter((item) => {
    const momentStr = getItemMoment(item);
    if (!momentStr) return false;
    const moment = parseISO(momentStr);
    return isSameDay(moment, date);
  });

  const hours = Array.from({ length: 24 }, (_, i) => i);

  return (
    <div className="border border-rule bg-surface flex flex-col h-[650px]">
      {/* View Header */}
      <div className="flex items-center justify-between border-b border-rule px-4 py-3 bg-canvas">
        <h3 className="text-sm font-semibold tracking-tight uppercase font-mono">
          {format(date, "EEEE, MMMM d, yyyy")}
        </h3>
        <span className="mono text-xs text-text-secondary">
          {dayItems.length} {dayItems.length === 1 ? "item" : "items"} scheduled
        </span>
      </div>

      {/* Grid Container */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto relative select-none">
        <div className="flex min-w-[320px] relative" style={{ height: `${24 * HOUR_HEIGHT}px` }}>
          {/* Hour labels */}
          <div className="w-16 shrink-0 border-r border-rule bg-canvas flex flex-col font-mono text-[10px] text-text-secondary">
            {hours.map((hour) => (
              <div
                key={hour}
                className="pr-2 text-right border-b border-rule/30 flex items-start justify-end pt-1"
                style={{ height: `${HOUR_HEIGHT}px` }}
              >
                {hour === 0 ? "12 AM" : hour === 12 ? "12 PM" : hour > 12 ? `${hour - 12} PM` : `${hour} AM`}
              </div>
            ))}
          </div>

          {/* Grid lines and absolute events */}
          <div className="flex-1 relative bg-surface">
            {/* Grid rows background */}
            {hours.map((hour) => (
              <div
                key={hour}
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    const clickY = e.nativeEvent.offsetY;
                    const clickedHour = hour + clickY / HOUR_HEIGHT;
                    const d = new Date(date);
                    d.setHours(Math.floor(clickedHour));
                    d.setMinutes(Math.floor((clickedHour % 1) * 60));
                    onOpenNewItem("event", d);
                  }
                }}
                className="border-b border-rule/10 hover:bg-elevated/40 transition-colors cursor-pointer"
                style={{ height: `${HOUR_HEIGHT}px` }}
              />
            ))}

            {/* Current time indicator line if today */}
            {isToday(date) && <CurrentTimeIndicator />}

            {/* Placed Items */}
            {dayItems.map((item) => {
              const account = accounts.find((a) => a.id === item.accountId);
              const momentStr = getItemMoment(item);
              const moment = parseISO(momentStr);
              const hour = moment.getHours() + moment.getMinutes() / 60;

              let top = hour * HOUR_HEIGHT;
              let height = HOUR_HEIGHT; // default 1 hour height for tasks or unset events

              if (item.kind === "event" && item.startsAt && item.endsAt) {
                const start = parseISO(item.startsAt);
                const end = parseISO(item.endsAt);
                const duration = Math.max(15, differenceInMinutes(end, start));
                height = (duration / 60) * HOUR_HEIGHT;
              }

              const status = resolveStatus(item);
              const provider = providerMeta[item.provider];
              const accentColor =
                status === "completed"
                  ? "var(--done)"
                  : status === "overdue"
                    ? "var(--danger)"
                    : provider.accent;

              return (
                <div
                  key={item.id}
                  onClick={() => onEditItem(item)}
                  style={{
                    position: "absolute",
                    top: `${top}px`,
                    height: `${height}px`,
                    left: "8px",
                    right: "8px",
                    borderLeft: `3px solid ${accentColor}`
                  }}
                  className="group bg-canvas border border-rule/60 p-2 cursor-pointer select-none overflow-hidden transition-all hover:bg-elevated hover:border-text flex flex-col justify-between rounded-[2px]"
                >
                  <div>
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className={cn(
                        "mono px-1 rounded-[1px] text-[8px] uppercase shrink-0",
                        status === "completed" ? "bg-done-bg text-done" :
                        status === "overdue" ? "bg-danger-bg text-danger" :
                        "bg-accent-bg text-accent"
                      )}>
                        {status}
                      </span>
                      <span className="mono text-[8px] text-text-secondary">{item.kind}</span>
                    </div>
                    <h4 className={cn(
                      "text-xs font-semibold leading-tight tracking-tight truncate",
                      status === "completed" && "line-through text-text-secondary"
                    )}>
                      {item.title}
                    </h4>
                    {item.notes && (
                      <p className="text-[10px] text-text-secondary leading-normal line-clamp-1 mt-0.5">
                        {item.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[9px] text-text-secondary font-mono mt-1 shrink-0">
                    <span>
                      {format(moment, "h:mm a")}
                      {item.kind === "event" && item.endsAt && ` - ${format(parseISO(item.endsAt), "h:mm a")}`}
                    </span>
                    {account && <span className="truncate max-w-[80px]">{account.label}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────
   WEEK VIEW
   ────────────────────────────────────────────────────────────────────── */

function WeekView({
  date,
  items,
  accounts,
  onEditItem,
  onOpenNewItem
}: {
  date: Date;
  items: UnifiedItem[];
  accounts: ConnectedAccount[];
  onEditItem: (item: UnifiedItem) => void;
  onOpenNewItem: (kind: "event" | "task", date?: Date) => void;
}) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const weekStart = startOfWeek(date, { weekStartsOn: 1 });
  const weekDays = eachDayOfInterval({
    start: weekStart,
    end: endOfWeek(date, { weekStartsOn: 1 })
  });

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 7 * HOUR_HEIGHT;
    }
  }, [date]);

  const hours = Array.from({ length: 24 }, (_, i) => i);

  return (
    <div className="border border-rule bg-surface flex flex-col h-[650px] overflow-hidden">
      {/* Week Headers */}
      <div className="grid grid-cols-[64px_repeat(7,1fr)] border-b border-rule bg-canvas shrink-0">
        <div className="border-r border-rule bg-canvas h-12 flex items-center justify-center font-mono text-[10px] text-text-secondary">
          GMT
        </div>
        {weekDays.map((day) => {
          const isCurrent = isToday(day);
          return (
            <div
              key={day.toISOString()}
              className={cn(
                "h-12 flex flex-col items-center justify-center border-r border-rule last:border-r-0 py-1.5",
                isCurrent && "bg-accent-bg"
              )}
            >
              <span className="mono text-[9px] uppercase tracking-wider text-text-secondary">
                {format(day, "EEE")}
              </span>
              <span className={cn(
                "text-sm font-semibold tracking-tight mt-0.5",
                isCurrent && "text-accent font-bold"
              )}>
                {format(day, "d")}
              </span>
            </div>
          );
        })}
      </div>

      {/* Grid container */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto relative select-none">
        <div className="flex relative" style={{ height: `${24 * HOUR_HEIGHT}px` }}>
          {/* Time axis */}
          <div className="w-16 shrink-0 border-r border-rule bg-canvas flex flex-col font-mono text-[10px] text-text-secondary">
            {hours.map((hour) => (
              <div
                key={hour}
                className="pr-2 text-right border-b border-rule/30 flex items-start justify-end pt-1"
                style={{ height: `${HOUR_HEIGHT}px` }}
              >
                {hour === 0 ? "12 AM" : hour === 12 ? "12 PM" : hour > 12 ? `${hour - 12} PM` : `${hour} AM`}
              </div>
            ))}
          </div>

          {/* 7 columns grid */}
          <div className="flex-1 grid grid-cols-7 relative bg-surface">
            {weekDays.map((day, dayIdx) => {
              // Get events/tasks on this specific day
              const dayItems = items.filter((item) => {
                const momentStr = getItemMoment(item);
                if (!momentStr) return false;
                return isSameDay(parseISO(momentStr), day);
              });

              return (
                <div key={day.toISOString()} className="relative border-r border-rule last:border-r-0 h-full">
                  {/* Grid hour cells */}
                  {hours.map((hour) => (
                    <div
                      key={hour}
                      onClick={(e) => {
                        if (e.target === e.currentTarget) {
                          const clickY = e.nativeEvent.offsetY;
                          const clickedHour = hour + clickY / HOUR_HEIGHT;
                          const d = new Date(day);
                          d.setHours(Math.floor(clickedHour));
                          d.setMinutes(Math.floor((clickedHour % 1) * 60));
                          onOpenNewItem("event", d);
                        }
                      }}
                      className="border-b border-rule/10 hover:bg-elevated/40 transition-colors cursor-pointer"
                      style={{ height: `${HOUR_HEIGHT}px` }}
                    />
                  ))}

                  {/* Red line for today if active column is today */}
                  {isToday(day) && <CurrentTimeIndicator leftOffset={0} />}

                  {/* Render items inside this day column */}
                  {dayItems.map((item) => {
                    const momentStr = getItemMoment(item);
                    const moment = parseISO(momentStr);
                    const hour = moment.getHours() + moment.getMinutes() / 60;

                    let top = hour * HOUR_HEIGHT;
                    let height = HOUR_HEIGHT;

                    if (item.kind === "event" && item.startsAt && item.endsAt) {
                      const start = parseISO(item.startsAt);
                      const end = parseISO(item.endsAt);
                      const duration = Math.max(15, differenceInMinutes(end, start));
                      height = (duration / 60) * HOUR_HEIGHT;
                    }

                    const status = resolveStatus(item);
                    const provider = providerMeta[item.provider];
                    const accentColor =
                      status === "completed"
                        ? "var(--done)"
                        : status === "overdue"
                          ? "var(--danger)"
                          : provider.accent;

                    return (
                      <div
                        key={item.id}
                        onClick={() => onEditItem(item)}
                        style={{
                          position: "absolute",
                          top: `${top}px`,
                          height: `${height}px`,
                          left: "4px",
                          right: "4px",
                          borderLeft: `2.5px solid ${accentColor}`
                        }}
                        className="group bg-canvas border border-rule/50 p-1 cursor-pointer select-none overflow-hidden hover:bg-elevated hover:border-text flex flex-col justify-between rounded-[2px]"
                      >
                        <div className="min-w-0">
                          <h4 className={cn(
                            "text-[10px] font-bold leading-tight truncate",
                            status === "completed" && "line-through text-text-secondary"
                          )}>
                            {item.title}
                          </h4>
                        </div>
                        <div className="text-[8px] font-mono text-text-secondary truncate shrink-0">
                          {format(moment, "h:mm a")}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────
   MONTH VIEW
   ────────────────────────────────────────────────────────────────────── */

function MonthView({
  date,
  items,
  accounts,
  onSelectDate,
  onEditItem,
  onOpenNewItem
}: {
  date: Date;
  items: UnifiedItem[];
  accounts: ConnectedAccount[];
  onSelectDate: (dateStr: string) => void;
  onEditItem: (item: UnifiedItem) => void;
  onOpenNewItem: (kind: "event" | "task", date?: Date) => void;
}) {
  const startMonth = startOfMonth(date);
  const endMonth = endOfMonth(date);
  const startGrid = startOfWeek(startMonth, { weekStartsOn: 1 });
  const endGrid = endOfWeek(endMonth, { weekStartsOn: 1 });

  const gridDays = eachDayOfInterval({ start: startGrid, end: endGrid });

  return (
    <div className="border border-rule bg-surface flex flex-col h-[650px] overflow-hidden">
      {/* Month Days header */}
      <div className="grid grid-cols-7 border-b border-rule bg-canvas shrink-0 font-mono text-[9px] uppercase tracking-wider text-text-secondary text-center py-2">
        <div>Mon</div>
        <div>Tue</div>
        <div>Wed</div>
        <div>Thu</div>
        <div>Fri</div>
        <div>Sat</div>
        <div>Sun</div>
      </div>

      {/* 5 or 6 Weeks grid */}
      <div className="flex-1 grid grid-cols-7 grid-rows-6 relative divide-x divide-y divide-rule/40 bg-surface">
        {gridDays.map((day) => {
          const isCurrentMonth = isSameMonth(day, date);
          const isDayToday = isToday(day);

          // Get items for this day
          const dayItems = items.filter((item) => {
            const momentStr = getItemMoment(item);
            if (!momentStr) return false;
            return isSameDay(parseISO(momentStr), day);
          });

          return (
            <div
              key={day.toISOString()}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  onOpenNewItem("event", startOfDay(day));
                }
              }}
              className={cn(
                "p-1.5 flex flex-col justify-between overflow-hidden relative transition-colors min-h-0",
                !isCurrentMonth && "bg-canvas/50 text-text-secondary/50",
                isCurrentMonth && "hover:bg-elevated/20 cursor-pointer"
              )}
            >
              {/* Day number */}
              <div className="flex items-center justify-between shrink-0 mb-1 select-none">
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectDate(format(day, "yyyy-MM-dd"));
                  }}
                  className={cn(
                    "mono text-[11px] font-bold h-5 w-5 flex items-center justify-center rounded-[2px] transition-colors cursor-pointer hover:bg-elevated",
                    isDayToday && "bg-accent text-white hover:bg-accent"
                  )}
                >
                  {format(day, "d")}
                </span>
                {dayItems.length > 0 && (
                  <span className="mono text-[9px] text-text-secondary">
                    {dayItems.length}
                  </span>
                )}
              </div>

              {/* Day items list */}
              <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
                {dayItems.slice(0, 3).map((item) => {
                  const status = resolveStatus(item);
                  const provider = providerMeta[item.provider];
                  const accentColor =
                    status === "completed"
                      ? "var(--done)"
                      : status === "overdue"
                        ? "var(--danger)"
                        : provider.accent;

                  return (
                    <div
                      key={item.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditItem(item);
                      }}
                      style={{ borderLeft: `2.5px solid ${accentColor}` }}
                      className="bg-canvas/30 hover:bg-elevated px-1.5 py-0.5 text-[9px] font-medium leading-none truncate transition-colors"
                      title={item.title}
                    >
                      {item.kind === "task" && "✓ "}
                      {item.title}
                    </div>
                  );
                })}
                {dayItems.length > 3 && (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDate(format(day, "yyyy-MM-dd"));
                    }}
                    className="text-[9px] text-accent font-mono hover:underline pl-1 cursor-pointer select-none"
                  >
                    + {dayItems.length - 3} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────
   HELPERS & INDICATORS
   ────────────────────────────────────────────────────────────────────── */

function CurrentTimeIndicator({ leftOffset = 64 }: { leftOffset?: number }) {
  const now = new Date();
  const minutesSinceMidnight = now.getHours() * 60 + now.getMinutes();
  const top = (minutesSinceMidnight / 60) * HOUR_HEIGHT;

  return (
    <div
      style={{
        position: "absolute",
        top: `${top}px`,
        left: 0,
        right: 0,
        height: "2px"
      }}
      className="bg-danger pointer-events-none z-10 flex items-center"
    >
      <div className="w-1.5 h-1.5 rounded-full bg-danger -translate-y-[2px]" />
    </div>
  );
}
