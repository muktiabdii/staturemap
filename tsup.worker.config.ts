import { defineConfig } from "tsup";
import type { Plugin } from "esbuild";
import path from "path";

const projectRoot = process.cwd();

// Intercept any import that resolves into the generated Prisma directory
// and emit it as a relative path from the output file (dist/) so the
// CJS require() resolves correctly at runtime.
const externalPrismaGenerated: Plugin = {
  name: "external-prisma-generated",
  setup(build) {
    build.onResolve({ filter: /src[/\\]generated[/\\]prisma/ }, (args) => {
      // Resolve the actual absolute path (alias already applied by esbuild)
      let resolvedPath = args.path;
      // Strip leading @/ alias if still present (fallback)
      if (resolvedPath.startsWith("@/")) {
        resolvedPath = resolvedPath.slice(2); // -> src/generated/prisma/client
      }
      // Make it relative from dist/ to project root
      // e.g. require("../src/generated/prisma/client")
      const absPath = path.resolve(projectRoot, resolvedPath);
      const relPath = path
        .relative(path.join(projectRoot, "dist"), absPath)
        .replace(/\\/g, "/");
      return { path: relPath, external: true };
    });
  },
};

export default defineConfig({
  entry: ["src/server/workers/index.ts"],
  outDir: "dist",
  format: ["cjs"],
  target: "node22",
  platform: "node",
  bundle: true,
  // @prisma/client (types used by base.repository.ts) and argon2 (native addon)
  // must remain external.
  external: ["@prisma/client", "argon2"],
  // externalPrismaGenerated intercepts the aliased resolved path before bundling.
  esbuildPlugins: [externalPrismaGenerated],
  // Resolve @/ path alias (mapped to "./" in tsconfig.json paths)
  esbuildOptions(options) {
    options.alias = { "@": "." };
  },
  splitting: false,
  sourcemap: false,
  clean: true,
  // Polyfill __dirname/__filename for the CJS output
  shims: true,
});
