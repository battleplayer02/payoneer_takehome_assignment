FROM node:20-alpine
WORKDIR /app

COPY services/reporting-service/package*.json ./services/reporting-service/
RUN cd services/reporting-service && npm install && ln -s /app/services/reporting-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/reporting-service/src/ ./services/reporting-service/src/
COPY services/reporting-service/tsconfig.json ./services/reporting-service/tsconfig.json

WORKDIR /app/services/reporting-service
EXPOSE 3007
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
