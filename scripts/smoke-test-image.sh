#!/bin/sh

# SPDX-FileCopyrightText: Copyright 2026 Element Creations Ltd.
#
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

# Smoke tests the Docker image given as the first argument: it starts with and
# without LOCKED_DOWN, sends the expected Content-Security-Policy, and refuses
# to start on a locked down configuration it cannot enforce.

set -eu

IMAGE="${1:?Usage: $0 <image>}"
CONTAINER=""

cleanup() {
    [ -z "$CONTAINER" ] || docker rm -f "$CONTAINER" > /dev/null
}
trap cleanup EXIT INT TERM

fail() {
    echo "FAIL: $*" >&2
    [ -z "$CONTAINER" ] || docker logs "$CONTAINER" >&2
    exit 1
}

# Starts a container with the given `docker run` options, on a read-only root
# filesystem as hardened deployments do
start() {
    cleanup
    CONTAINER=$(docker run --detach --read-only --tmpfs /tmp --publish 127.0.0.1::8080 "$@" "$IMAGE")
}

# Waits for the container to serve requests, and sets $URL to its address
wait_until_healthy() {
    URL="http://$(docker port "$CONTAINER" 8080/tcp)"
    for _ in $(seq 1 50); do
        if curl --silent --fail --output /dev/null "$URL/health"; then
            return
        fi
        sleep 0.2
    done
    fail "the container did not become healthy"
}

# Checks that the Content-Security-Policy sent for the path $1 has the
# directive $2
expect_csp() {
    csp=$(curl --silent --output /dev/null --dump-header - "$URL$1" | grep -i '^content-security-policy:') \
        || fail "no Content-Security-Policy on $1"
    case "$csp" in
        *" $2;"*) ;;
        *) fail "expected '$2' in the policy of $1, got: $csp" ;;
    esac
}

# Checks that the Content-Security-Policy sent for / is the one in
# public/_headers, which static hosting sends
expect_static_csp() {
    expected=$(sed -n 's/^[[:space:]]*Content-Security-Policy: //p' "$(dirname "$0")/../public/_headers")
    actual=$(curl --silent --output /dev/null --dump-header - "$URL/" | tr -d '\r' | sed -n 's/^[Cc]ontent-[Ss]ecurity-[Pp]olicy: //p')
    [ "$actual" = "$expected" ] || fail "expected the policy in public/_headers, got: $actual"
}

# Checks that the configuration injected in the page has the entry $1
expect_config() {
    config=$(curl --silent "$URL/" | sed -n 's/.*data-config="\([^"]*\)".*/\1/p' | base64 -d) \
        || fail "no configuration in the page"
    case "$config" in
        *"$1"*) ;;
        *) fail "expected '$1' in the configuration, got: $config" ;;
    esac
}

# Checks that a container with the given `docker run` options stops by itself
# with an error mentioning $1
expect_refused() {
    message="$1"
    shift
    start "$@"
    for _ in $(seq 1 50); do
        if [ "$(docker inspect --format '{{.State.Running}}' "$CONTAINER")" = false ]; then
            [ "$(docker inspect --format '{{.State.ExitCode}}' "$CONTAINER")" != 0 ] \
                || fail "the container exited successfully with: $*"
            docker logs "$CONTAINER" 2>&1 | grep --quiet --fixed-strings "$message" \
                || fail "expected '$message' in the logs with: $*"
            return
        fi
        sleep 0.2
    done
    fail "the container started with: $*"
}

echo "Default configuration"
start
wait_until_healthy
expect_static_csp
expect_config '"lockedDown": false'

echo "Locked down"
start \
    --env LOCKED_DOWN=true \
    --env SERVER_NAME=example.com \
    --env SYNAPSE_API_ROOT=https://matrix.example.com/ \
    --env MAS_API_ROOT=https://auth.example.com:8443/
wait_until_healthy
expect_config '"lockedDown": true'
LOCKED_CONNECT_SRC="connect-src 'self' https://matrix.example.com https://auth.example.com:8443 https://api.github.com https://docs.element.io"
# A static asset path, and a request nginx rejects before routing it
for path in / /assets/missing.js /%; do
    expect_csp "$path" "img-src 'self' blob: data:"
    expect_csp "$path" "$LOCKED_CONNECT_SRC"
done

echo "Refused configurations"
expect_refused "LOCKED_DOWN must be" \
    --env LOCKED_DOWN=yes
expect_refused "MAS_API_ROOT is required" \
    --env LOCKED_DOWN=true \
    --env SERVER_NAME=example.com \
    --env SYNAPSE_API_ROOT=https://matrix.example.com/
expect_refused "SERVER_NAME is required" \
    --env LOCKED_DOWN=true \
    --env SYNAPSE_API_ROOT=https://matrix.example.com/ \
    --env MAS_API_ROOT=https://auth.example.com/
expect_refused "SYNAPSE_API_ROOT may only contain" \
    --env LOCKED_DOWN=true \
    --env SERVER_NAME=example.com \
    --env 'SYNAPSE_API_ROOT=https://matrix.example.com/"; add_header X "' \
    --env MAS_API_ROOT=https://auth.example.com/
expect_refused "MAS_API_ROOT must start with" \
    --env LOCKED_DOWN=true \
    --env SERVER_NAME=example.com \
    --env SYNAPSE_API_ROOT=https://matrix.example.com/ \
    --env MAS_API_ROOT=auth.example.com

echo "OK"
