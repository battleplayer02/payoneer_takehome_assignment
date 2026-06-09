FROM node:20-alpine
WORKDIR /app

COPY services/notification-service/package*.json ./services/notification-service/
RUN cd services/notification-service && npm install && ln -s /app/services/notification-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/notification-service/src/ ./services/notification-service/src/
COPY services/notification-service/tsconfig.json ./services/notification-service/tsconfig.json

WORKDIR /app/services/notification-service
EXPOSE 3009
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
