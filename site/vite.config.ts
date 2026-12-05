import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The checker source and the sample cases live in the repository root and are
// bundled into the page, so the browser runs exactly the code the CLI runs.
export default defineConfig({
  plugins: [react()],
  base: "./",
  server: { fs: { allow: [".."] } },
  build: { outDir: "../docs", emptyOutDir: true },
});
