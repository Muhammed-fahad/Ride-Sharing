FROM node:24-bookworm-slim
WORKDIR /srv
COPY --chown=node:node server.mjs .
USER node
ENV NODE_ENV=production
CMD ["node","server.mjs"]
