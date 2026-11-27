FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY --from=build /app/public ./public
# Mount a persistent volume here so the database survives restarts.
VOLUME /app/data
EXPOSE 3000
CMD ["node", "--no-warnings", "server/index.js"]
