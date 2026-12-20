# The sync service's image. Built from this folder: docker build server
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app

# The packages first: they only install again when these two files change.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY src ./src

# Not as root. As a number, so Kubernetes can tell that it isn't (runAsNonRoot).
RUN mkdir /data && chown 1000:1000 /data
USER 1000
EXPOSE 8080
CMD ["node", "src/main.ts"]
