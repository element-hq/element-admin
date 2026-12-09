#!/bin/sh

# SPDX-FileCopyrightText: Copyright 2025 New Vector Ltd.
# SPDX-FileCopyrightText: Copyright 2025, 2026 Element Creations Ltd.
#
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

set -eux

# In the index.html, we have a variable injected which stores the runtime
# configuration as a base64 encoded JSON string. This script replaces that
# variable with the actual configuration.
#
# The Dockerfile sets up a symlink from /tmp/index.runtime.html to
# /dist/index.runtime.html, which nginx will try to load (see docker/nginx.conf)
# falling back to /dist/index.html

SOURCE=/dist/index.html
DEST=/tmp/index.runtime.html
SERVER_NAME="${SERVER_NAME:-}"
SYNAPSE_API_ROOT="${SYNAPSE_API_ROOT:-}"
MAS_API_ROOT="${MAS_API_ROOT:-}"
LOCKED_DOWN="${LOCKED_DOWN:-false}"

# configure-csp.sh runs first and stops the container unless LOCKED_DOWN is
# 'true' or 'false'.

CONFIG=$(base64 -w 0 <<EOF
{
  "serverName": "$SERVER_NAME",
  "synapseApiRoot": "$SYNAPSE_API_ROOT",
  "masApiRoot": "$MAS_API_ROOT",
  "lockedDown": $LOCKED_DOWN
}
EOF
)

sed "s/APP_CONFIG_PLACEHOLDER/${CONFIG}/" "$SOURCE" > "$DEST"
