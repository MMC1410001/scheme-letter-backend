# ---------- 1. Build Stage ----------
FROM node:20-alpine AS builder

WORKDIR /app

# Install deps (better caching)
COPY package*.json ./
RUN npm ci

# Copy source
COPY . .

# Build project
RUN npm run build


# ---------- 2. Production Stage ----------
FROM node:20-alpine

WORKDIR /app

ENV NODE_ENV=production

# Create non-root user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Copy only required files
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist

# Remove dev dependencies
RUN npm prune --omit=dev

# Fix permissions
RUN chown -R appuser:appgroup /app

USER appuser

EXPOSE 3000

CMD ["node", "dist/main.js"]