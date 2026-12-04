import { defineConfig } from "vite";

export default defineConfig({
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:9966",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api(?=\/|$)/, "/petclinic/api"),
      },
    },
  },
});
