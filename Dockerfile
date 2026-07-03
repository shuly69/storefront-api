# ---------- Build stage ----------
FROM node:22-alpine AS builder
WORKDIR /app

# Install dependencies (including dev) for the build.
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

# Compile the app and generate the Prisma client.
COPY . .
RUN npx prisma generate
RUN npm run build

# ---------- Runtime stage ----------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Only production dependencies in the final image.
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npx prisma generate

COPY --from=builder /app/dist ./dist

EXPOSE 3000
# Apply pending migrations, then start the server.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
