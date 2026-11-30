import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { productPdfAssets } from "./tools/vite-pdf-assets";

export default defineConfig({
  plugins: [vue(), productPdfAssets()],
  server: {
    host: "127.0.0.1",
    port: 5296,
    strictPort: true,
    proxy: { "/api": { target: "http://127.0.0.1:28086", rewrite: (path) => path.replace(/^\/api/, "") } },
  },
});
