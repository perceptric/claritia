# The tunnel relay, live editing on the email canvas and emails over SMTP: one small always-on process.
FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY relay/package.json relay/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && rm -rf /root/.npm
COPY relay/relay.mjs relay/server.mjs relay/collab.mjs relay/smtp.mjs ./
USER node
EXPOSE 8080 2525
CMD ["node", "server.mjs"]
