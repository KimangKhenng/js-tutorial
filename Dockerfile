FROM node:22-alpine AS dependencies
WORKDIR /app
# Uses the pnpm version from "packageManager" in package.json
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
# --ignore-scripts: "prepare" sets up git hooks, and there is no git here
RUN pnpm install --prod --frozen-lockfile --ignore-scripts

# No build step: Node runs the .ts files directly
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
USER node
EXPOSE 3000
CMD ["node", "src/server.ts"]
