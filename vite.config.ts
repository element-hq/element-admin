// SPDX-FileCopyrightText: Copyright 2025 New Vector Ltd.
// SPDX-FileCopyrightText: Copyright 2025, 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { devtools as tanstackDevtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import formatjs from "@formatjs/unplugin/vite";
import viteReact from "@vitejs/plugin-react";
import {
  createRunnableDevEnvironment,
  defineConfig,
  resolveConfig,
  type Plugin,
  type UserConfig,
} from "vite";

export default defineConfig(({ mode }) => ({
  build: {
    sourcemap: true,
  },

  resolve: {
    tsconfigPaths: true,
    alias: [
      // A stub that injects no <style> element, unlike the package.
      {
        find: /^react-remove-scroll-bar(\/constants)?$/,
        replacement: fileURLToPath(
          new URL("src/utils/remove-scroll-bar.ts", import.meta.url),
        ),
      },
      ...(mode === "production"
        ? [
            // We load the translations from the compiled files, so we don't need the
            // message parser, which reduces the bundle size
            {
              find: "@formatjs/icu-messageformat-parser",
              replacement: "@formatjs/icu-messageformat-parser/no-parser.js",
            },
          ]
        : []),
    ],
  },

  // The tests run against `vite preview`, so it sends the production CSP.
  preview: {
    headers: {
      "Content-Security-Policy": productionCsp(),
    },
  },

  plugins: [
    tanstackDevtools(),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    viteReact({ compiler: true }),
    formatjs({
      // We only remove the default message in production, so that in
      // development we get a feedback even if we did not update the
      // translations yet
      removeDefaultMessage: mode === "production",
    }),
    tailwindcss(),
    vitePluginPrerender(),
  ],
}));

/** The Content-Security-Policy from `public/_headers` */
function productionCsp(): string {
  const headers = readFileSync(new URL("public/_headers", import.meta.url), {
    encoding: "utf8",
  });
  const csp = /^\s*Content-Security-Policy:\s*(.+)$/m.exec(headers)?.[1];
  if (!csp) throw new Error("No Content-Security-Policy in public/_headers");
  return csp;
}

/** Plugin to pre-render the react root with the suspense boundary at build-time */
function vitePluginPrerender(): Plugin {
  let config: UserConfig | undefined;

  return {
    name: "prerender",
    apply: "build",
    enforce: "post",

    applyToEnvironment(environment) {
      // Only apply in the client build.
      return environment.name === "client";
    },

    config(resolvedConfig) {
      config = {
        ...resolvedConfig,
        dev: {
          ...resolvedConfig.dev,
          moduleRunnerTransform: true,
        },
        server: {
          ...resolvedConfig.server,
          perEnvironmentStartEndDuringDev: true,
        },
        ssr: { ...resolvedConfig.ssr, target: "node" },
        appType: "custom",
        environments: {
          prerender: {},
        },
        // It is expected that all the expected functionality, be it transformations or rewrites,
        // would be handled by the main build process and cached. Having the plugins run again leads
        // to problems, as they would attempt to transform already transformed code.
        plugins: [],
      };
    },

    async transformIndexHtml(html: string): Promise<string> {
      if (!config) {
        throw new Error("config not loaded");
      }

      const resolvedConfig = await resolveConfig(config, "serve");

      // Create a new runnable dev environment, which will let us import
      // modules built by vite
      const environment = createRunnableDevEnvironment(
        "prerender",
        resolvedConfig,
        {
          hot: false,
          runnerOptions: {
            hmr: {
              logger: false,
            },
          },
        },
      );

      await environment.init();

      // Import the prerender module
      const { render } =
        // eslint-disable-next-line @typescript-eslint/consistent-type-imports
        await environment.runner.import<typeof import("@/prerender")>(
          "/src/prerender",
        );

      // Render the component to a string
      const rendered = await render();

      // And swap the div in the index.html with the pre-rendered component
      // This must be kept in sync with index.html
      return html.replace(
        /<div id="app"([^>]*)><\/div>/,
        (_match, attributes: string) =>
          `<div id="app"${attributes}>${rendered}</div>`,
      );
    },
  };
}
