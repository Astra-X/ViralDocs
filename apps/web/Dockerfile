FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/web/package.json apps/web/tsconfig.json ./apps/web/

RUN npm ci --workspace=@viraldocs/shared --workspace=@viraldocs/web --include-workspace-root

COPY packages/shared/src ./packages/shared/src
COPY apps/web ./apps/web/

ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NODE_ENV=production

RUN npm --workspace=@viraldocs/shared run build \
 && npm --workspace=@viraldocs/web run build

EXPOSE 3000

CMD ["npm", "--workspace=@viraldocs/web", "run", "start"]
