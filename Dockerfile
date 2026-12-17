# OVRO API + Isolated Python Consent-to-Compute Worker
FROM node:20-slim

# Install Python 3 for the isolated Consent-to-Compute worker
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN npm ci --workspace=@ovro/shared --workspace=@ovro/api --include-workspace-root=false

# Copy source for shared, api, and python compute worker
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
COPY workers/compute-worker ./workers/compute-worker

# Build shared types and API server
RUN npm run build --workspace=@ovro/shared \
  && npm run build --workspace=@ovro/api \
  && mkdir -p /app/apps/api/data /app/apps/api/storage/vault \
  && chmod -R 777 /app/apps/api/data /app/apps/api/storage

ENV NODE_ENV=production
ENV PYTHON_BIN=python3
ENV PORT=7860

EXPOSE 7860

WORKDIR /app/apps/api
CMD ["node", "dist/index.js"]
