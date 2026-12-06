import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";
export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: "autoUpdate",
    includeAssets: [
      "favicon/favicon.ico",
      "favicon/favicon-96x96.png",
      "favicon/apple-touch-icon.png",
      "favicon/web-app-manifest-192x192.png",
      "favicon/web-app-manifest-512x512.png",
    ],
    manifest: {
      name: "OrdinaDeck",
      short_name: "OrdinaDeck",
      description: "Manage your freelance business workspace.",
      theme_color: "#062C3B",
      background_color: "#062C3B",
      display: "standalone",
      start_url: "/",
      icons: [
        { src: "/favicon/web-app-manifest-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/favicon/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      ],
    },
    workbox: { globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2,mp3}"] },
  })],
  server: { proxy: { "/api": "http://localhost:8787" } },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
});
