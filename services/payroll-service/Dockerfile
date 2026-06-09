FROM node:20-alpine
WORKDIR /app

COPY services/payroll-service/package*.json ./services/payroll-service/
RUN cd services/payroll-service && npm install && ln -s /app/services/payroll-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/payroll-service/src/ ./services/payroll-service/src/
COPY services/payroll-service/tsconfig.json ./services/payroll-service/tsconfig.json

WORKDIR /app/services/payroll-service
EXPOSE 3004
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
