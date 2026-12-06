FROM node:22-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --chown=node:node . .

ENV NODE_ENV=production
ENV HOST=0.0.0.0
EXPOSE 4174
USER node
CMD ["npm", "start"]
