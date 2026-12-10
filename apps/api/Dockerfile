FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/api/package.json apps/api/tsconfig.json ./apps/api/
COPY prisma ./prisma/

RUN npm ci --workspace=@viraldocs/shared --workspace=@viraldocs/api --include-workspace-root

COPY packages/shared/src ./packages/shared/src
COPY apps/api/src ./apps/api/src

RUN npx prisma generate --schema=prisma/schema.prisma \
 && npm --workspace=@viraldocs/shared run build \
 && npm --workspace=@viraldocs/api run build

ENV NODE_ENV=production
EXPOSE 4000

CMD ["node", "apps/api/dist/server.js"]
