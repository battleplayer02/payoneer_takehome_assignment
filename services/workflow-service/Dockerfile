FROM node:20-alpine
WORKDIR /app

COPY services/workflow-service/package*.json ./services/workflow-service/
RUN cd services/workflow-service && npm install && ln -s /app/services/workflow-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/workflow-service/src/ ./services/workflow-service/src/
COPY services/workflow-service/tsconfig.json ./services/workflow-service/tsconfig.json

WORKDIR /app/services/workflow-service
EXPOSE 3008
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
