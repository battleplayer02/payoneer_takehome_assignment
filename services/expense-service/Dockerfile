FROM node:20-alpine
WORKDIR /app

COPY services/expense-service/package*.json ./services/expense-service/
RUN cd services/expense-service && npm install && ln -s /app/services/expense-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/expense-service/src/ ./services/expense-service/src/
COPY services/expense-service/tsconfig.json ./services/expense-service/tsconfig.json

WORKDIR /app/services/expense-service
EXPOSE 3003
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
