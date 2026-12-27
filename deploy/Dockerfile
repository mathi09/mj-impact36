# Two images from one build: "app" answers visitors, "tools" holds the commands
# of the person who runs the server. Neither contains a secret.
# NODE_IMAGE is there for networks that need their own certificate or proxy in it.
ARG NODE_IMAGE=node:22-trixie-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
# Packages may not run programs of their own while they are installed.
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
# The folder may come from somebody whose files nobody else can read. Here everybody may.
RUN STANDALONE=1 npm run build && npm run build:tools && chmod -R a+rX .next/standalone .next/static public build supabase

FROM ${NODE_IMAGE} AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /src/.next/standalone ./
COPY --from=build /src/.next/static ./.next/static
COPY --from=build /src/public ./public
USER node
LABEL org.impact360.image=app
CMD ["node", "server.js"]

FROM ${NODE_IMAGE} AS tools
# The same main version as the database.
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client-17 && rm -rf /var/lib/apt/lists/*
WORKDIR /tools
ENV NODE_ENV=production
COPY --from=build /src/build/tools ./
COPY --from=build /src/supabase/migrations ./supabase/migrations
USER node
LABEL org.impact360.image=tools
ENTRYPOINT ["node"]
