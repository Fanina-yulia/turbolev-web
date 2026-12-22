import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every student page renders per request from the database; the new
  // cache-components model adds nothing here and conflicts with route config.
  cacheComponents: false,
  partialPrefetching: false,
  // Test/dev-only database path (PGlite + drizzle-kit push) is imported
  // dynamically; keep it out of the server bundle so optional driver deps
  // of drizzle-kit are not resolved at build time.
  serverExternalPackages: ["drizzle-kit", "@electric-sql/pglite"],
  // Curriculum JSON is read with fs at request time; make sure the files are
  // traced into every serverless function bundle.
  outputFileTracingIncludes: {
    "/**/*": ["./src/content/units/**/*", "./src/content/listening/**/*"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
