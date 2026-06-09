FROM node:20-alpine
WORKDIR /app

COPY services/invoice-service/package*.json ./services/invoice-service/
RUN cd services/invoice-service && npm install && ln -s /app/services/invoice-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/invoice-service/src/ ./services/invoice-service/src/
COPY services/invoice-service/tsconfig.json ./services/invoice-service/tsconfig.json

WORKDIR /app/services/invoice-service
EXPOSE 3010
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
