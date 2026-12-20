FROM node:22-alpine
WORKDIR /app
COPY . .
RUN mkdir -p /data && chown node:node /data
ENV QUOTA_FILE=/data/usage.json PORT=8080 HOST=0.0.0.0
USER node
EXPOSE 8080
CMD ["node", "index.mjs"]
