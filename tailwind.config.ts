import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["'DM Sans'", "'Segoe UI'", "system-ui", "sans-serif"],
        mono: ["'DM Mono'", "'Consolas'", "monospace"]
      },
      colors: {
        canvas: "var(--canvas)",
        surface: "var(--surface)",
        elevated: "var(--elevated)",
        rule: "var(--rule)",
        text: "var(--text)",
        "text-secondary": "var(--text-secondary)",
        accent: "var(--accent)",
        "accent-bg": "var(--accent-bg)",
        danger: "var(--danger)",
        "danger-bg": "var(--danger-bg)",
        done: "var(--done)",
        "done-bg": "var(--done-bg)"
      }
    }
  },
  plugins: []
};

export default config;
