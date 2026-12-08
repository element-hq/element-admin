// SPDX-FileCopyrightText: Copyright 2025 New Vector Ltd.
// SPDX-FileCopyrightText: Copyright 2025, 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { createBrowserHistory, createRouter } from "@tanstack/react-router";

import type { AppConfig } from "@/config";
import { queryClient } from "@/query";
// Import the generated route tree
import { routeTree } from "@/routeTree.gen";
import { useAuthStore } from "@/stores/auth";

/**
 * Create the router instance
 *
 * @param config The runtime configuration, exposed to routes in the context
 * @returns The router
 */
export const createAppRouter = (config: AppConfig) => {
  const router = createRouter({
    routeTree,
    history: createBrowserHistory(),
    context: {
      queryClient,
      config,
    },
    defaultPreload: "intent",
    scrollRestoration: true,
    defaultStructuralSharing: true,
    defaultPreloadStaleTime: 0,
  });

  useAuthStore.subscribe((oldState, newState) => {
    if (!!oldState.credentials !== !!newState.credentials) {
      // Everything auth-derived is now stale, *except* the /callback route: it
      // is not auth-derived data, it is the auth transition itself. This
      // subscriber fires synchronously from inside its loader (via
      // `saveCredentials`), and an unscoped invalidate would retire that
      // in-flight loader and re-run it after the one-shot authorization code
      // has been consumed. Left alone, it finishes with its own redirect,
      // which re-evaluates all route guards anyway.
      router.invalidate({ filter: (match) => match.routeId !== "/callback" });
    }
  });

  return router;
};

export type AppRouter = ReturnType<typeof createAppRouter>;

// Register the router instance for type safety
declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter;
  }
}
