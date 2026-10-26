# ThaparTalk — single image that builds the React client and serves it from Express.
FROM node:20-bookworm-slim
WORKDIR /app

# Install deps first (better layer caching)
COPY package*.json ./
COPY server/package*.json ./server/
COPY client/package*.json ./client/
RUN npm install && npm install --prefix server && npm install --prefix client

# Build the client; Express serves client/dist in production
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000
CMD ["npm", "start"]
