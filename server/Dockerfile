FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY nest-cli.json tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production
ENV PORT=3000
ENV HABIT_DATA_DIR=/data

EXPOSE 3000
VOLUME ["/data"]

CMD ["node", "dist/main.js"]
