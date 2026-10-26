import { configDefaults, defineConfig } from "vitest/config"

export default defineConfig({
  base: "/",
  server: {
    host: true,
  },
  test: {
    exclude: [...configDefaults.exclude, "experimental/**"],
  },
})
