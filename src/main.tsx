// SPDX-FileCopyrightText: Copyright 2025 New Vector Ltd.
// SPDX-FileCopyrightText: Copyright 2025, 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { RouterProvider } from "@tanstack/react-router";
import { createRoot, hydrateRoot } from "react-dom/client";

import { App } from "@/app";
import { InvalidConfigError, parseConfig } from "@/config";
import { preloadLocale } from "@/intl";
import { createAppRouter } from "@/router";
import { InvalidConfig } from "@/ui/errors";

const rootElement = document.querySelector<HTMLElement>("#app");
if (!rootElement) {
  throw new Error("Root element not found");
}

try {
  const router = createAppRouter(parseConfig(rootElement.dataset));

  // If there is something in the root element, hydrate, else fallback to
  // creating a new root
  if (rootElement.innerHTML) {
    // oxlint-disable-next-line unicorn/prefer-top-level-await
    (async () => {
      // This will trigger the loading everything in the router.
      // We do this before trying to render/hydrate, to avoid flickering to a blank
      // screen (which TanStack Router will do if it is loading the matches)
      await Promise.all([
        // Preload the locale data
        preloadLocale(),
        // Preload anything from the router
        router.load(),
      ]);

      hydrateRoot(
        rootElement,
        <App>
          <RouterProvider router={router} />
        </App>,
        {
          onRecoverableError: (error) => {
            // React doesn't like that we use `renderToString` to render a
            // suspense boundary fallback. This is very much intentional, so we
            // can safely ignore this
            if (error instanceof Error && error.message.includes("#419")) {
              return;
            }

            console.error(error);
          },
        },
      );
    })();
  } else {
    // This is the fallback during development, when we don't have a pre-rendered
    // spinner. We want to start rendering as soon as possible so that devtools
    // get rendered; we don't care about pre-loading the router
    const root = createRoot(rootElement);

    root.render(
      <App>
        <RouterProvider router={router} />
      </App>,
    );
  }
} catch (error) {
  if (!(error instanceof InvalidConfigError)) {
    throw error;
  }

  console.error(error);
  createRoot(rootElement).render(
    <App>
      <InvalidConfig error={error} />
    </App>,
  );
}
