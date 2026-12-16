FROM node:22.22.2-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tini qrencode && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://github.com/nervosnetwork/fiber/releases/download/v0.11.0-rc2/fnn_v0.11.0-rc2-x86_64-linux-portable.tar.gz -o /tmp/fnn.tar.gz \
 && tar -xzf /tmp/fnn.tar.gz -C /usr/local/bin fnn && rm /tmp/fnn.tar.gz \
 && echo '1e2258c2738b496866e1978adec6b2acec46f7dda48e94c160a27a53e60f47fb  /usr/local/bin/fnn' | sha256sum -c -
RUN curl -fsSL https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt -o /etc/supa.crt \
 && echo '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7  /etc/supa.crt' | sha256sum -c -
ENV NODE_EXTRA_CA_CERTS=/etc/supa.crt
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/db packages/db
COPY packages/engine packages/engine
COPY packages/fiber-client packages/fiber-client
COPY apps/api apps/api
RUN npm install -g pnpm@9.15.0 && pnpm --filter '@hasp/api...' install --frozen-lockfile && pnpm --filter '@hasp/api...' build
COPY infra/configs infra/configs
COPY infra/scripts/organiser-gateway.mjs infra/scripts/phone.mjs infra/scripts/
COPY infra/railway infra/railway
ENTRYPOINT ["/usr/bin/tini","--","node","infra/railway/start.mjs"]
