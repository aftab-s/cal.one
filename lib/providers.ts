import type { Provider } from "@/lib/types";

export const providerMeta: Record<
  Provider,
  { label: string; description: string; tint: string; accent: string }
> = {
  google: {
    label: "Google",
    description: "Calendar + Tasks",
    tint: "#F0F5FF",
    accent: "#1A73E8"
  },
  microsoft: {
    label: "Microsoft",
    description: "Outlook + To Do",
    tint: "#F0FFF4",
    accent: "#0078D4"
  }
};
