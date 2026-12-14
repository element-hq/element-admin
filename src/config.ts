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
  v.forward(
    v.partialCheck(
      [["serverName"], ["synapseApiRoot"], ["masApiRoot"]],
      (config) =>
        config.serverName !== null ||
        (config.synapseApiRoot === null && config.masApiRoot === null),
      "Required when synapseApiRoot or masApiRoot is set",
    ),
    ["serverName"],
  ),
);

export type AppConfig = v.InferOutput<typeof AppConfigSchema>;

// Must be kept in sync with index.html and docker/replace-config.sh
const PLACEHOLDER = "APP_CONFIG_PLACEHOLDER";

/**
 * The `config` entry of the `#app` element's `dataset`, decoded to JSON
 */
const EncodedConfigSchema = v.pipe(
  v.optional(v.string(), PLACEHOLDER),
  v.union([
    v.literal(PLACEHOLDER),
    v.pipe(v.string(), v.base64("The configuration is not valid base64")),
  ]),
  // The placeholder means nothing injected a configuration: decode it to an
  // empty one, so that the defaults apply
  v.transform((encoded) => (encoded === PLACEHOLDER ? "{}" : atob(encoded))),
  v.parseJson(),
);

const ConfigSchema = v.pipe(EncodedConfigSchema, AppConfigSchema);

/**
 * The injected configuration did not pass validation
 */
export class InvalidConfigError extends Error {
  override name = "InvalidConfigError";
  readonly issues: [v.GenericIssue, ...v.GenericIssue[]];

  constructor(issues: [v.GenericIssue, ...v.GenericIssue[]]) {
    super(`The injected configuration is invalid\n${v.summarize(issues)}`);
    this.issues = issues;
  }
}

/**
 * Parse the configuration from the `dataset` of the `#app` element
 *
 * @param dataset The `dataset` of the element
 * @returns The parsed configuration
 * @throws {InvalidConfigError} If the configuration is invalid
 */
export const parseConfig = (dataset: DOMStringMap): AppConfig => {
  const result = v.safeParse(ConfigSchema, dataset["config"]);
  if (!result.success) {
    throw new InvalidConfigError(result.issues);
  }

  return result.output;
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
