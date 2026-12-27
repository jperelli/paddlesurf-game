FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /opt/yarn*
WORKDIR /app
ENV NODE_ENV=production PORT=80 DB_PATH=/data/scores.db
COPY --from=build /app/dist ./dist
COPY server ./server
COPY --from=build /app/node_modules/ws ./node_modules/ws
VOLUME /data
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1
CMD ["node", "server/index.mjs"]
