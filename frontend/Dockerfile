FROM node:20-alpine AS build

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install --legacy-peer-deps

COPY frontend/ ./
COPY legal/ /legal/

RUN npm run build
# Self-host Monaco assets so the browser never chases a 3rd-party CDN
# sourcemap (the notorious `loader.js.map` 404) and to improve load latency.
RUN mkdir -p /app/dist/monaco && \
    cp -r node_modules/monaco-editor/min/vs /app/dist/monaco/vs && \
    find /app/dist/monaco/vs -name '*.js' -exec sed -i '/^\/\/# sourceMappingURL=/d' {} +

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
RUN mkdir -p /var/cache/nginx/s3
# nginx config is mounted via docker-compose
EXPOSE 80
