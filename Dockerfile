FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY --from=build /app/node_modules ./node_modules
# Chromium prints the PDF exports.
RUN npx playwright-core install --with-deps chromium && rm -rf /var/lib/apt/lists/* && mkdir -p /data && chown node:node /data
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/package.json /app/next.config.mjs ./
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/samples ./samples
USER node
ENV DATA_DIR=/data PORT=3000
EXPOSE 3000
CMD ["node_modules/.bin/next", "start"]
