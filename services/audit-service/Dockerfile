FROM node:20-alpine
WORKDIR /app

COPY services/audit-service/package*.json ./services/audit-service/
RUN cd services/audit-service && npm install && ln -s /app/services/audit-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/audit-service/src/ ./services/audit-service/src/
COPY services/audit-service/tsconfig.json ./services/audit-service/tsconfig.json

WORKDIR /app/services/audit-service
EXPOSE 3006
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
