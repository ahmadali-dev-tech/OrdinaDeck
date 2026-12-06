# OrdinaDeck Pro: UI redesign notes
- Palette "Lagoon & Saffron": tokens in src/index.css (:root / .dark). Change colours there only.
- Fonts: Bricolage Grotesque (headings) + DM Sans (body) via @fontsource-variable.
- Animations: animate.css (modals, menus, stagger) + framer-motion (nav pill, count-up, segmented control).
- Icons: lucide for UI, react-icons for real brand logos (WhatsApp, Telegram, Upwork, Fiverr, PayPal...). See src/components/ui/BrandIcon.tsx to add more.
- Charts: src/components/charts/charts.tsx (AreaGlow, GradientBars, Donut, Gauge, Sparkline).
- Background art: public/bg/*.svg. Replace with your own photos/illustrations if you like.
