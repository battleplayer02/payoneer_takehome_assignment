FROM node:20-alpine
WORKDIR /app

COPY services/pdp-sidecar/package*.json ./services/pdp-sidecar/
RUN cd services/pdp-sidecar && npm install && ln -s /app/services/pdp-sidecar/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/pdp-sidecar/src/ ./services/pdp-sidecar/src/
COPY services/pdp-sidecar/tsconfig.json ./services/pdp-sidecar/tsconfig.json

WORKDIR /app/services/pdp-sidecar
EXPOSE 3005
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
