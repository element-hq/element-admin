// SPDX-FileCopyrightText: Copyright 2025 New Vector Ltd.
// SPDX-FileCopyrightText: Copyright 2025, 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import * as v from "valibot";

// An optional URL, where an empty string means it is not set
const OptionalUrlSchema = v.pipe(
  v.optional(v.string(), ""),
  v.trim(),
  v.union([
    v.pipe(
      v.literal(""),
      v.transform(() => null),
    ),
    v.pipe(v.string(), v.url()),
  ]),
);

/**
 * The runtime-defineable configuration
 *
 * This is stored as a base64'd JSON object in the `data-config` attribute of
 * the `#app` element, which `docker/replace-config.sh` sets at container start.
 */
const AppConfigSchema = v.pipe(
  v.object({
    serverName: v.pipe(
      v.optional(v.string(), ""),
      v.trim(),
      v.transform((s) => (s === "" ? null : s)),
    ),
    synapseApiRoot: OptionalUrlSchema,
    masApiRoot: OptionalUrlSchema,
    lockedDown: v.optional(v.boolean(), false),
  }),
  v.check(
    (config) =>
      config.serverName !== null ||
      (config.synapseApiRoot === null && config.masApiRoot === null),
    "The API roots need a server name",
  ),
);

export type AppConfig = v.InferOutput<typeof AppConfigSchema>;

const defaultConfig: AppConfig = {
  serverName: null,
  synapseApiRoot: null,
  masApiRoot: null,
  lockedDown: false,
};

// Must be kept in sync with index.html and docker/replace-config.sh
const PLACEHOLDER = "APP_CONFIG_PLACEHOLDER";

/**
 * The `dataset` of the `#app` element
 */
const DatasetSchema = v.object({
  config: v.pipe(
    v.optional(v.string(), PLACEHOLDER),
    v.union([
      // If we see the placeholder, nothing injected a configuration: use an
      // empty one, so that the defaults apply
      v.pipe(
        v.literal(PLACEHOLDER),
        v.transform(() => ({})),
      ),
      v.pipe(
        v.string(),
        v.base64(),
        v.transform((encoded) => atob(encoded)),
        v.parseJson(),
      ),
    ]),
    AppConfigSchema,
  ),
});

/**
 * Parse the configuration from the `dataset` of the `#app` element, falling
 * back to the defaults if it is invalid
 *
 * @param dataset The `dataset` of the element
 * @returns The parsed configuration
 */
export const parseConfig = (dataset: DOMStringMap): AppConfig => {
  const result = v.safeParse(DatasetSchema, dataset);
  if (result.success) {
    return result.output.config;
  }

  console.warn(
    "Failed to parse configuration, falling back to the default configuration",
    result.issues,
  );
  return defaultConfig;
};

/**
 * Whether the given server is the configured one. The configured API roots
 * only apply to that server.
 *
 * @param config The runtime configuration
 * @param serverName The server name the API calls are for
 */
export const isConfiguredServer = (
  config: AppConfig,
  serverName: string,
): boolean =>
  config.serverName?.toLocaleLowerCase() === serverName.toLocaleLowerCase();
