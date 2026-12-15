import type { Config } from "tailwindcss";

const token = (name: string) => `var(--${name})`;

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    // Only three radii (plus none/full for dots and switches).
    borderRadius: {
      none: "0",
      sm: "3px",
      md: "6px",
      lg: "8px",
      full: "9999px",
    },
    // No shadows in this design.
    boxShadow: { none: "none" },
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        surface: { DEFAULT: token("surface"), sunken: token("surface-sunken") },
        ink: { DEFAULT: token("ink"), muted: token("ink-muted") },
        line: { DEFAULT: token("line"), strong: token("line-strong") },
        petrol: { DEFAULT: token("petrol"), strong: token("petrol-strong"), tint: token("petrol-tint") },
        "on-petrol": token("on-petrol"),
        deadline: { DEFAULT: token("deadline"), tint: token("deadline-tint") },
        risk: { DEFAULT: token("risk"), tint: token("risk-tint") },
        done: { DEFAULT: token("done"), tint: token("done-tint") },
      },
    },
  },
  plugins: [],
};
export default config;
