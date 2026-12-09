# =============================================================================
# StatureMap — Multi-stage Dockerfile
# Targets: app | worker | migrator
#
# Build args:
#   NEXT_PUBLIC_APP_URL  — public URL of the app (inlined at Next.js build time)
#
# Usage:
#   docker build --target app    -t staturemap-app    .
#   docker build --target worker -t staturemap-worker .
#   docker build --target migrator -t staturemap-migrator .
# =============================================================================

# -----------------------------------------------------------------------------
# Stage: base
# Common Node.js Alpine base shared by all stages.
# Alpine is musl-based; argon2 and Prisma have musl prebuilts.
# -----------------------------------------------------------------------------
FROM node:22-alpine AS base

# openssl is required by Prisma's query engine on Alpine.
# libc6-compat provides glibc compatibility shims (needed by some deps).
RUN apk add --no-cache openssl libc6-compat

WORKDIR /app

# -----------------------------------------------------------------------------
# Stage: deps
# Install ALL dependencies (including devDependencies) for build steps.
# lockfileVersion 3 requires npm >= 7; Node 22 ships npm 10 — compatible.
# -----------------------------------------------------------------------------
FROM base AS deps

COPY package.json package-lock.json ./

# npm ci is deterministic and uses the lockfile exactly.
# Scripts must run: @prisma/client postinstall creates the .prisma/client
# type stub required by TypeScript; esbuild postinstall installs its binary
# for tsup. The project's own postinstall (prisma generate) fails safely
# (|| exit 0) because prisma/ is not copied into this stage yet.
RUN npm ci

# -----------------------------------------------------------------------------
# Stage: builder
# Generate Prisma Client for Linux, then build Next.js and worker bundle.
# devDependencies (prisma CLI, tsup, tsx, typescript) are available here.
# -----------------------------------------------------------------------------
FROM deps AS builder

ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}

# Copy source after deps so layer cache is preserved when only source changes.
COPY . .

# Remove any .env the host may have; the builder must not bake secrets.
RUN rm -f .env .env.local .env.production .env.production.local

# Generate Prisma Client for the current platform (linux-musl on Alpine).
# This overwrites the Windows engine that was checked in and produces
# libquery_engine-linux-musl*.so.node under src/generated/prisma/.
# DATABASE_URL is required by prisma.config.ts (env() throws if absent)
# but prisma generate does NOT connect to the database — the value is
# only used to validate the config file. A dummy DSN is safe here.
RUN DATABASE_URL="postgresql://x:x@localhost:5432/x" npx prisma generate

# The prisma-client generator emits TypeScript sources. Next.js compiles
# them via Turbopack, but the worker (plain Node) needs JavaScript.
# 1. Remove the ESM-only line (import.meta is invalid in CJS; the native
#    __dirname already resolves to the correct directory).
# 2. Compile all generated .ts files to .js (tsc excludes its own outDir,
#    so we compile to a staging dir and copy the .js files back in-place).
# After this step the folder contains both .ts (for Next.js type-aware
# builds) and .js (for the worker's CJS require).
RUN sed -i "s|globalThis\['__dirname'\] = path.dirname(fileURLToPath(import.meta.url))|/* CJS: native __dirname used */|" src/generated/prisma/client.ts
RUN npx tsc -p tsconfig.generated.json
RUN cp -r src-generated-js/. src/generated/prisma/ && rm -rf src-generated-js

# Build Next.js (output: "standalone" is set in next.config.ts).
# NEXT_PUBLIC_APP_URL is inlined into the client bundle here.
RUN npm run build

# Build the worker bundle.
RUN npm run worker:build

# -----------------------------------------------------------------------------
# Stage: app-runtime-deps
# Install only production dependencies for the app runtime stage.
# This keeps the final app image small and free of dev tools.
# -----------------------------------------------------------------------------
FROM base AS app-runtime-deps

COPY package.json package-lock.json ./
# Scripts skipped here: production runtime does not need esbuild/prisma CLI
# binaries, and the .prisma type stub is only needed for typechecking at
# build time. argon2 installs its prebuilt binary without a build step.
RUN npm ci --omit=dev --ignore-scripts

# -----------------------------------------------------------------------------
# Stage: app
# Production Next.js standalone server.
# Copies the standalone output from builder, not the full source tree.
# -----------------------------------------------------------------------------
FROM base AS app

# Create non-root user. UID/GID 1001 avoids conflict with the node user (1000).
RUN addgroup --system --gid 1001 nodejs
RUN adduser  --system --uid 1001 nextjs
RUN adduser  nextjs nodejs

WORKDIR /app

# Copy standalone output — this self-contained directory includes a minimal
# node_modules trace and the compiled server.js.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./

# Copy static assets and public directory, which standalone omits by default.
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Remove .env if Next.js build copied it into standalone (it does on some
# versions); secrets are injected at runtime via environment variables.
RUN rm -f .env .env.local .env.production .env.production.local

# Create the cache directory with correct ownership so Next.js ISR writes
# succeed without permission errors at runtime.
RUN mkdir -p .next/cache && chown -R nextjs:nodejs .next/cache

USER nextjs

# PORT and HOSTNAME are read by .next/standalone/server.js at startup.
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

EXPOSE 3000

CMD ["node", "server.js"]

# -----------------------------------------------------------------------------
# Stage: worker
# BullMQ worker process.
# Runs the tsup-compiled bundle (dist/index.js) with its external dependencies
# available in node_modules and src/generated/prisma/.
# -----------------------------------------------------------------------------
FROM base AS worker

RUN addgroup --system --gid 1001 nodejs
RUN adduser  --system --uid 1001 nextjs
RUN adduser  nextjs nodejs

WORKDIR /app

# Production dependencies — shared base for worker runtime.
# We copy from app-runtime-deps to avoid re-running npm ci.
COPY --from=app-runtime-deps /app/node_modules ./node_modules

# Worker bundle: dist/index.js requires("../src/generated/prisma/client")
# which resolves to /app/src/generated/prisma/client relative to /app/dist/.
COPY --from=builder --chown=nextjs:nodejs /app/dist ./dist

# Generated Prisma Client — built for linux-musl by the builder stage.
# Includes the libquery_engine-linux-musl*.so.node binary.
COPY --from=builder --chown=nextjs:nodejs /app/src/generated/prisma ./src/generated/prisma

USER nextjs

ENV NODE_ENV=production

CMD ["node", "dist/index.js"]

# -----------------------------------------------------------------------------
# Stage: migrator
# Runs "prisma migrate deploy" as a one-shot container.
# Requires DATABASE_URL at runtime (injected by deploy.sh via --env-file).
# Prisma CLI is in devDependencies — available because this stage installs
# all deps. dotenv/config is imported by prisma.config.ts.
# -----------------------------------------------------------------------------
FROM base AS migrator

WORKDIR /app

# Install all deps (including devDependencies) so prisma CLI is available.
# Scripts run so the @prisma/client type stub is present for prisma.config.ts.
COPY package.json package-lock.json ./
RUN npm ci

# Copy only what prisma migrate deploy needs:
#   - prisma.config.ts   (Prisma v6 config file; reads DATABASE_URL via dotenv)
#   - prisma/schema.prisma
#   - prisma/migrations/
#   - tsconfig.generated.json + src/generated/prisma/ (Linux engine binary;
#     migrate deploy itself only reads schema and migrations)
COPY prisma.config.ts ./
COPY tsconfig.generated.json ./
COPY prisma ./prisma
COPY --from=builder /app/src/generated/prisma ./src/generated/prisma

# DATABASE_URL must be provided at runtime — not set here.
ENV NODE_ENV=production

CMD ["npx", "prisma", "migrate", "deploy"]
