# Crossly seller MCP server (@crossly/mcp), stdio transport.
# Built from this repo's seller/ source, so the image does not depend on the npm registry copy.
#
#   docker build -t crossly-mcp .
#   docker run -i --rm -e CROSSLY_PAT=crossly_pat_... crossly-mcp
#
# Env: CROSSLY_PAT (required); CROSSLY_API_BASE_URL, CROSSLY_STOREFRONT_ID and the rest are listed in seller/README.md.

FROM node:22-alpine AS build
WORKDIR /app
COPY seller/package.json ./
RUN npm install --no-audit --no-fund --ignore-scripts
COPY seller/tsconfig.json ./
COPY seller/src ./src
RUN npx tsc -p tsconfig.json \
 && find dist \( -name '*.map' -o -name '*.d.ts' \) -delete

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json /app/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && npm cache clean --force
COPY --from=build /app/dist ./dist
USER node
ENTRYPOINT ["node", "/app/dist/index.js"]
