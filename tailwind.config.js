/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "hsl(var(--bg))", surface: "hsl(var(--surface))", muted: "hsl(var(--muted))",
        border: "hsl(var(--border))", fg: "hsl(var(--fg))", subtle: "hsl(var(--subtle))",
        ink: "hsl(var(--ink))",
        primary: { DEFAULT: "hsl(var(--primary))", fg: "hsl(var(--primary-fg))", soft: "hsl(var(--primary-soft))" },
        accent: { DEFAULT: "hsl(var(--accent))", soft: "hsl(var(--accent-soft))" },
        success: "hsl(var(--success))", danger: "hsl(var(--danger))", warn: "hsl(var(--warn))",
      },
      borderRadius: { sm: "7px", md: "10px", lg: "14px", xl: "14px", "2xl": "22px" },
      fontFamily: {
        sans: ['"DM Sans Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
        display: ['"Bricolage Grotesque Variable"', '"DM Sans Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px hsl(200 60% 12% / .05), 0 8px 24px -12px hsl(200 60% 12% / .14)",
        lift: "0 2px 4px hsl(200 60% 12% / .06), 0 18px 40px -16px hsl(190 90% 25% / .32)",
        glow: "0 0 0 1px hsl(var(--primary) / .35), 0 10px 30px -8px hsl(var(--primary) / .55)",
      },
      keyframes: {
        shimmer: { "100%": { transform: "translateX(100%)" } },
        floaty: { "0%,100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-8px)" } },
        pulseRing: { "0%": { boxShadow: "0 0 0 0 hsl(var(--glow) / .5)" }, "100%": { boxShadow: "0 0 0 10px hsl(var(--glow) / 0)" } },
      },
      animation: { floaty: "floaty 6s ease-in-out infinite", pulseRing: "pulseRing 1.8s ease-out infinite" },
    },
  },
  plugins: [],
};
