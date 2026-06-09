FROM node:20-alpine
WORKDIR /app

COPY services/permission-service/package*.json ./services/permission-service/
RUN cd services/permission-service && npm install && ln -s /app/services/permission-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/permission-service/src/ ./services/permission-service/src/
COPY services/permission-service/tsconfig.json ./services/permission-service/tsconfig.json

WORKDIR /app/services/permission-service
EXPOSE 3002
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
