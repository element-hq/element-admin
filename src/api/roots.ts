// SPDX-FileCopyrightText: Copyright 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import type { QueryClient } from "@tanstack/react-query";

import { authMetadataQuery } from "@/api/auth";
import { synapseRootQuery } from "@/api/matrix";
import { isConfiguredServer, type AppConfig } from "@/config";

/** Where the API calls of a session go */
export interface ApiRoots {
  /** The root of the Client-Server API, which also serves the auth metadata */
  synapseRoot: string;

  /** The base URL of the MAS admin API, without a trailing slash */
  masRoot: string;
}

/**
 * Resolves the API roots of a server, from the configuration where it has
 * them for this server, else through discovery.
 *
 * @param queryClient The TanStack Query Client
 * @param config The runtime configuration
 * @param serverName The server name to resolve the roots of
 */
export const resolveApiRoots = async (
  queryClient: QueryClient,
  config: AppConfig,
  serverName: string,
): Promise<ApiRoots> => {
  const synapseRoot = await queryClient.query({
    ...synapseRootQuery(config, serverName),
    staleTime: "static",
  });

  if (isConfiguredServer(config, serverName) && config.masApiRoot !== null) {
    return { synapseRoot, masRoot: config.masApiRoot.replace(/\/$/, "") };
  }

  const authMetadata = await queryClient.query({
    ...authMetadataQuery(synapseRoot),
    staleTime: "static",
  });

  // There is an edge-case where the issuer is not the same as where MAS is deployed.
  // In this case, we rely on the GraphQL endpoint to determine the MAS API
  // root. Ideally MAS would tell us in the metadata the exact base.
  const graphqlEndpoint =
    authMetadata["org.matrix.matrix-authentication-service.graphql_endpoint"];
  const masRoot = graphqlEndpoint
    ? graphqlEndpoint.replace(/\/graphql$/, "")
    : authMetadata.issuer.replace(/\/$/, "");

  return { synapseRoot, masRoot };
};
