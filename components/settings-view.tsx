"use client";

import { useState } from "react";
import type { ConnectedAccount, Provider, ServiceType } from "@/lib/types";
import { providerMeta } from "@/lib/providers";

interface SettingsViewProps {
  accounts: ConnectedAccount[];
  setAccounts: React.Dispatch<React.SetStateAction<ConnectedAccount[]>>;
}

export function SettingsView({ accounts, setAccounts }: SettingsViewProps) {
  const [newLabel, setNewLabel] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newProvider, setNewProvider] = useState<Provider>("google");
  const [syncCalendar, setSyncCalendar] = useState(true);
  const [syncTasks, setSyncTasks] = useState(true);
  const [error, setError] = useState("");

  const [loading, setLoading] = useState(false);

  function handleToggleConnection(id: string) {
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === id ? { ...acc, connected: !acc.connected } : acc))
    );
  }

  function handleToggleService(id: string, service: ServiceType) {
    setAccounts((prev) =>
      prev.map((acc) => {
        if (acc.id !== id) return acc;
        const exists = acc.services.includes(service);
        const services = exists
          ? acc.services.filter((s) => s !== service)
          : [...acc.services, service];
        return { ...acc, services };
      })
    );
  }

  async function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim() || !newEmail.trim()) {
      setError("Please fill in all fields.");
      return;
    }

    const services: ServiceType[] = [];
    if (syncCalendar) services.push("calendar");
    if (syncTasks) services.push("task");

    if (services.length === 0) {
      setError("Please select at least one sync service.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newEmail.trim(),
          provider: newProvider,
          services,
          label: newLabel.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to initiate connection");
      }

      if (data.redirectUrl) {
        // Redirect to Composio Hosted OAuth Page
        window.location.href = data.redirectUrl;
      } else {
        throw new Error("No redirect URL returned");
      }
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred.");
      setLoading(false);
    }
  }

  function handleDeleteAccount(id: string) {
    if (confirm("Are you sure you want to delete this integration account?")) {
      setAccounts((prev) => prev.filter((acc) => acc.id !== id));
    }
  }

  return (
    <div className="space-y-8 max-w-4xl mx-auto py-2">
      {/* Integrations Grid */}
      <section className="border border-rule bg-surface p-5 rounded-[3px]">
        <h3 className="mono text-text-secondary mb-4">Provider Integrations</h3>
        <div className="grid gap-6 sm:grid-cols-2">
          {Object.entries(providerMeta).map(([key, meta]) => {
            const linked = accounts.filter((a) => a.provider === key);
            return (
              <div key={key} className="border border-rule p-4 bg-canvas flex flex-col justify-between rounded-[2px]">
                <div>
                  <h4 className="text-base font-semibold tracking-tight">{meta.label}</h4>
                  <p className="text-xs text-text-secondary mt-1">{meta.description}</p>
                </div>
                <div className="mt-4 flex items-center justify-between text-xs pt-3 border-t border-rule/50">
                  <span className="text-text-secondary">{linked.length} account(s) linked</span>
                  <span className={linked.some((a) => a.connected) ? "text-done font-medium" : "text-text-secondary"}>
                    {linked.some((a) => a.connected) ? "● Active" : "○ Disconnected"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Linked Accounts List */}
      <section className="border border-rule bg-surface p-5 rounded-[3px]">
        <h3 className="mono text-text-secondary mb-4">Linked Accounts & Service Sync</h3>
        {accounts.length === 0 ? (
          <p className="text-sm text-text-secondary text-center py-6">No linked accounts. Add one below.</p>
        ) : (
          <div className="space-y-4">
            {accounts.map((acc) => (
              <div key={acc.id} className="border border-rule p-4 bg-canvas flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-[2px]">
                {/* Account Identity */}
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] font-mono text-xs font-bold text-white"
                    style={{ backgroundColor: acc.color }}
                  >
                    {acc.provider === "google" ? "G" : "M"}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{acc.label}</p>
                    <p className="text-xs text-text-secondary truncate">{acc.email}</p>
                  </div>
                </div>

                {/* Service Sync Selection */}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer font-mono select-none">
                    <input
                      type="checkbox"
                      checked={acc.services.includes("calendar")}
                      onChange={() => handleToggleService(acc.id, "calendar")}
                      className="accent-accent"
                    />
                    <span>Calendar Sync</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-mono select-none">
                    <input
                      type="checkbox"
                      checked={acc.services.includes("task")}
                      onChange={() => handleToggleService(acc.id, "task")}
                      className="accent-accent"
                    />
                    <span>Tasks Sync</span>
                  </label>
                </div>

                {/* Controls */}
                <div className="flex items-center gap-3 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleConnection(acc.id)}
                    className={`underline underline-offset-2 hover:text-text ${
                      acc.connected ? "text-text-secondary" : "text-accent font-medium"
                    }`}
                  >
                    {acc.connected ? "Disconnect" : "Connect"}
                  </button>
                  <span className="text-rule">·</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteAccount(acc.id)}
                    className="text-danger hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add New Mock Account */}
      <section className="border border-rule bg-surface p-5 rounded-[3px]">
        <h3 className="mono text-text-secondary mb-4">Connect New Mock Account</h3>
        <form onSubmit={handleAddAccount} className="space-y-4">
          {error && <p className="text-xs text-danger">{error}</p>}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mono block text-text-secondary mb-1">Display Name</label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Personal Mail"
                className="field"
              />
            </div>
            <div>
              <label className="mono block text-text-secondary mb-1">Email Address</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="user@example.com"
                className="field"
              />
            </div>
            <div>
              <label className="mono block text-text-secondary mb-1">Provider</label>
              <select
                value={newProvider}
                onChange={(e) => setNewProvider(e.target.value as Provider)}
                className="field"
              >
                <option value="google">Google Cloud</option>
                <option value="microsoft">Microsoft 365</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-6 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-mono select-none">
                <input
                  type="checkbox"
                  checked={syncCalendar}
                  onChange={(e) => setSyncCalendar(e.target.checked)}
                  className="accent-accent"
                />
                <span>Sync Calendar Events</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-mono select-none">
                <input
                  type="checkbox"
                  checked={syncTasks}
                  onChange={(e) => setSyncTasks(e.target.checked)}
                  className="accent-accent"
                />
                <span>Sync Tasks/Todos</span>
              </label>
            </div>
             <button
              type="submit"
              disabled={loading}
              className="rounded-[3px] bg-accent px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              {loading ? "Connecting..." : "Connect Account"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
