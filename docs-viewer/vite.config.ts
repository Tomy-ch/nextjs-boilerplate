import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // 配信先のパスが変わっても、相対 URL で資材を読めるようにする。
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // 部品内の `@/` もアプリ本体と同じ `src` を参照する。
      "@": fileURLToPath(new URL("../src", import.meta.url)),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
