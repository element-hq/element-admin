#!/bin/sh

# Copyright 2026 Element Creations Ltd.
#
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
# Please see LICENSE files in the repository root for full details.

# Generate /tmp/csp.conf, which defines the img-src and connect-src values of
# the Content-Security-Policy in security_headers.conf. When LOCKED_DOWN=true,
# they only allow the deployment's own servers.
#
# Writing to /tmp/ allows this to work on read-only root filesystems. The
# destination can be given as the first argument, which the tests use.
#
# This is the only script validating LOCKED_DOWN, and it runs before
# replace-config.sh.

set -eu

DEST="${1:-/tmp/csp.conf}"
LOCKED_DOWN="${LOCKED_DOWN:-false}"

fail() {
    echo "$0: $*" >&2
    exit 1
}

# Prints the origin of the http(s) URL in the variable named $1. It ends up in
# a quoted nginx string, so anything outside this character set is refused.
origin() {
    url="$2"
    case "$url" in
        '') fail "$1 is required when LOCKED_DOWN=true" ;;
        *[!A-Za-z0-9.:/_~%-]*)
            fail "$1 may only contain letters, digits and . : / _ ~ % -, got '$url'"
            ;;
        http://* | https://*) ;;
        *) fail "$1 must start with http:// or https://, got '$url'" ;;
    esac
    authority="${url#*://}"
    authority="${authority%%/*}"
    case "$authority" in
        '' | [!A-Za-z0-9]* | *[!A-Za-z0-9.:-]* | *:*:* | *: | *:*[!0-9]*)
            fail "$1 must have a host name and an optional port, got '$url'"
            ;;
    esac
    echo "${url%%://*}://$authority"
}

case "$LOCKED_DOWN" in
    false)
        IMG_SRC="'self' blob: data: https:"
        CONNECT_SRC="*"
        ;;
    true)
        # Without the API roots, the app looks them up on servers the policy
        # does not allow. The app rejects API roots without SERVER_NAME.
        [ -n "${SERVER_NAME:-}" ] || fail "SERVER_NAME is required when LOCKED_DOWN=true"
        SYNAPSE_ORIGIN=$(origin SYNAPSE_API_ROOT "${SYNAPSE_API_ROOT:-}")
        MAS_ORIGIN=$(origin MAS_API_ROOT "${MAS_API_ROOT:-}")
        IMG_SRC="'self' blob: data:"
        # The dashboard reads the latest ESS release from GitHub, or from the
        # ESS Pro release notes feed.
        CONNECT_SRC="'self' $SYNAPSE_ORIGIN $MAS_ORIGIN https://api.github.com https://docs.element.io"
        ;;
    *)
        # The app falls back to its defaults on an invalid configuration, which
        # would silently unlock it, so any other value stops the container.
        fail "LOCKED_DOWN must be 'true' or 'false', got '$LOCKED_DOWN'"
        ;;
esac

# A map is defined for every request, including errors nginx answers before
# processing any location.
cat > "$DEST" <<EOF
map "" \$csp_img_src { default "$IMG_SRC"; }
map "" \$csp_connect_src { default "$CONNECT_SRC"; }
EOF
