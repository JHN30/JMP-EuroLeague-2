import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Keep the shared runtime cacheable when application code changes.
          groups: [{
            name: "vendor",
            test: /[\\/]node_modules[\\/](react|react-dom|react-router|@tanstack[\\/](react-query|query-core))[\\/]/,
          }],
        },
      },
    },
  },
});
