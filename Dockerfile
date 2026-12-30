# Dockerfile
# The API. Built from the top folder, because the packages are shared in one lock file.
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
COPY apps/mobile/package.json apps/mobile/
RUN npm ci --workspace api --omit=dev --no-audit --no-fund

COPY apps/api apps/api
WORKDIR /app/apps/api
# Stops the build here if the parts for images and PDFs don't work on this system
RUN node -e "Promise.all([import('sharp'), import('@napi-rs/canvas'), import('pdfkit')]).then(() => console.log('ok'))"

USER node
EXPOSE 4000
CMD ["node", "src/server.js"]
