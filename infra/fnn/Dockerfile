FROM debian:bookworm-slim

ARG FNN_VERSION=v0.11.0-rc2

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        openssl \
        tini \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL "https://github.com/nervosnetwork/fiber/releases/download/${FNN_VERSION}/fnn_${FNN_VERSION}-x86_64-linux-portable.tar.gz" -o /tmp/fnn.tar.gz \
    && tar -xzf /tmp/fnn.tar.gz -C /usr/local/bin fnn fnn-cli \
    && chmod +x /usr/local/bin/fnn /usr/local/bin/fnn-cli \
    && rm -f /tmp/fnn.tar.gz

WORKDIR /fiber
ENV FIBER_HOME=/fiber

COPY entrypoint.sh /usr/local/bin/hasp-fnn-entrypoint.sh
RUN chmod +x /usr/local/bin/hasp-fnn-entrypoint.sh

EXPOSE 8227 8228
VOLUME ["/fiber"]

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/hasp-fnn-entrypoint.sh"]
