FROM node:20-alpine
RUN apk add --no-cache python3 make g++
WORKDIR /app

COPY services/auth-service/package*.json ./services/auth-service/
RUN cd services/auth-service && npm install && ln -s /app/services/auth-service/node_modules /app/node_modules

COPY shared/ ./shared/
COPY services/auth-service/src/ ./services/auth-service/src/
COPY services/auth-service/tsconfig.json ./services/auth-service/tsconfig.json

WORKDIR /app/services/auth-service
EXPOSE 3001
CMD ["npx", "ts-node", "--transpile-only", "--project", "tsconfig.json", "src/index.ts"]
