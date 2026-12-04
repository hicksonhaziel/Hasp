#!/bin/sh
set -eu

BASE_DIR="${FIBER_HOME:-/fiber}"
CONFIG_PATH="${FIBER_CONFIG:-/etc/fnn/config.yml}"

mkdir -p "$BASE_DIR/ckb" "$BASE_DIR/fiber"

if [ ! -f "$BASE_DIR/ckb/key" ]; then
    # Generate a 32-byte secp256k1 private key (64 hex chars, no 0x prefix).
    # fnn encrypts this file on first startup using FIBER_SECRET_KEY_PASSWORD.
    openssl rand -hex 32 > "$BASE_DIR/ckb/key"
    chmod 600 "$BASE_DIR/ckb/key"
    echo "[hasp-fnn] Generated new encrypted-pending key at $BASE_DIR/ckb/key" >&2
fi

if [ -z "${FIBER_SECRET_KEY_PASSWORD:-}" ]; then
    echo "FIBER_SECRET_KEY_PASSWORD must be set" >&2
    exit 1
fi

exec fnn -d "$BASE_DIR" -c "$CONFIG_PATH"
