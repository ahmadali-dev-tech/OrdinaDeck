/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "hsl(var(--bg))", surface: "hsl(var(--surface))", muted: "hsl(var(--muted))",
        border: "hsl(var(--border))", fg: "hsl(var(--fg))", subtle: "hsl(var(--subtle))",
        primary: { DEFAULT: "hsl(var(--primary))", fg: "hsl(var(--primary-fg))", soft: "hsl(var(--primary-soft))" },
        success: "hsl(var(--success))", danger: "hsl(var(--danger))", warn: "hsl(var(--warn))",
      },
      borderRadius: { lg: "10px", md: "8px", sm: "6px" },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};
