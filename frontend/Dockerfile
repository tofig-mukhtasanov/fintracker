FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM alpine:3.24
LABEL org.opencontainers.image.source="https://github.com/tofig-mukhtasanov/fintracker"
RUN apk add --no-cache libstdc++ libatomic && addgroup -S node && adduser -S node -G node
COPY --from=build /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production
# adapter-node listens on 0.0.0.0 by default, which refuses nginx over IPv6.
ENV HOST=::
COPY package.json ./
COPY --from=deps /app/node_modules node_modules
COPY --from=build /app/build build
USER node
EXPOSE 3000
CMD ["node", "build"]
