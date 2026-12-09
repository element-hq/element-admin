// SPDX-FileCopyrightText: Copyright 2025 New Vector Ltd.
// SPDX-FileCopyrightText: Copyright 2025, 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { useRouteContext } from "@tanstack/react-router";
import { coerce, parseRange, satisfies, type SemVer } from "verkit";

import type { AppConfig } from "@/config";

/** What the availability of a feature can depend on */
interface FeatureInputs {
  config: AppConfig;

  /** The MAS version, or `null` if it is unknown or could not be parsed */
  masVersion: SemVer | null;
}

/**
 * A feature which is available when the MAS version is in the given range. It
 * is unavailable when that version is `null`.
 */
const masVersionIn = (range: string) => {
  const parsed = parseRange(range, { includePrerelease: true });
  return ({ masVersion }: FeatureInputs): boolean =>
    masVersion !== null && satisfies(masVersion, parsed);
};

/**
 * A feature which loads resources from arbitrary servers, so is unavailable
 * when the deployment is locked down
 */
const unlessLockedDown = ({ config }: FeatureInputs): boolean =>
  !config.lockedDown;

const featureDefinitions = {
  personalTokens: masVersionIn(">=1.5.0"),
  devices: masVersionIn(">=1.20.0"),
  clientLogos: unlessLockedDown,
  remoteSupportContacts: unlessLockedDown,
} as const satisfies Record<string, (inputs: FeatureInputs) => boolean>;

export type Features = Record<keyof typeof featureDefinitions, boolean>;

/**
 * Resolve which features are available. The `/_console` route calls this in
 * its `beforeLoad` and puts the result in the route context, as `features`.
 *
 * @param inputs What the availability of the features depends on
 * @param inputs.config The runtime configuration
 * @param inputs.masVersion The version MAS reports, or `null` if it does not
 *   report one
 * @returns A record indicating which features are available
 */
export const resolveFeatures = ({
  config,
  masVersion,
}: {
  config: AppConfig;
  masVersion: string | null;
}): Features => {
  const inputs: FeatureInputs = {
    config,
    masVersion: masVersion === null ? null : coerce(masVersion),
  };
  return Object.fromEntries(
    Object.entries(featureDefinitions).map(([feature, isAvailable]) => [
      feature,
      isAvailable(inputs),
    ]),
  ) as Features;
};

/**
 * A hook to get which features are available, for components rendered within
 * the console. Loaders read `features` from their route context.
 *
 * @returns A record indicating which features are available
 */
export const useFeatures = (): Features =>
  useRouteContext({ from: "/_console", select: ({ features }) => features });
