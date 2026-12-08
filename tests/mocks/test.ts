// SPDX-FileCopyrightText: Copyright 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { defineNetworkFixture, type NetworkFixture } from "@msw/playwright";
import { expect, test as base } from "@playwright/test";
import { http, passthrough } from "msw";
import { HttpNetworkFrame } from "msw/experimental";

import { type DeploymentName, deployments } from "./handlers";

interface Fixtures {
  /**
   * The handler deployment for this test. An option fixture, so a whole spec or
   * describe block can swap it: `test.use({ deployment: "plainMas" })`. It is a
   * name rather than a handler array; see `deployments` in `./handlers` for why.
   */
  deployment: DeploymentName;

  /**
   * MSW, bound to the browser context via `context.route()`. Auto-enabled, so
   * tests only touch it to override a handler: `network.use(...)` prepends, so
   * a narrow override wins over the deployment.
   */
  network: NetworkFixture;

  /**
   * Fails the test if the page reports a Content-Security-Policy violation.
   * `vite preview` sends the production policy, see vite.config.ts.
   */
  csp: null;
}

export const test = base.extend<Fixtures>({
  deployment: ["essPro", { option: true }],

  network: [
    async ({ context, deployment, baseURL }, use) => {
      // The app's own documents and assets have to pass through to the static
      // server, or strict mode below would fail the test. `baseURL` may or may
      // not end in a slash, so the pattern goes through `URL` rather than
      // concatenation.
      const appDocuments = baseURL && new URL("*", baseURL).toString();

      const network = defineNetworkFixture({
        context,
        // MSW skips URLs that look like static assets by default, which would
        // send the ESS Pro release feed (`feed.xml`) to the real internet.
        skipAssetRequests: false,
        handlers: [
          ...(appDocuments
            ? [http.get(appDocuments, () => passthrough())]
            : []),
          ...deployments[deployment](),
        ],
        // Strict: an unhandled request fails the test naming the URL. Without
        // it, a forgotten endpoint hits the real internet and surfaces as an
        // opaque `ERR_NAME_NOT_RESOLVED` behind a generic error screen.
        onUnhandledFrame({ frame, defaults }) {
          // URLs the page minted for itself are the exception. The header
          // avatar arrives as a `Blob` and `useImageBlob` turns it into an
          // object URL, so the `<img>` loads `blob:http://…/<uuid>`. WebKit
          // routes those through `context.route()` and Chromium does not, so
          // this only affects the tablet and mobile projects, whose `iPad` and
          // `iPhone 15` descriptors default to WebKit. No handler can match a
          // page-minted URL, so failing on one would make those projects
          // unusable.
          if (frame instanceof HttpNetworkFrame) {
            const { protocol } = new URL(frame.data.request.url);
            if (protocol === "blob:" || protocol === "data:") return;
          }
          defaults.error();
        },
      });

      await network.enable();
      await use(network);
      await network.disable();
    },
    { auto: true },
  ],

  csp: [
    async ({ page, browserName }, use, testInfo) => {
      const violations: string[] = [];
      await page.exposeFunction("reportCspViolation", (violation: string) => {
        violations.push(violation);
      });
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (event) => {
          void (
            globalThis as unknown as {
              reportCspViolation: (violation: string) => Promise<void>;
            }
          ).reportCspViolation(
            `${event.violatedDirective} ${event.blockedURI}`,
          );
        });
      });

      await use(null);

      // Outside of Chromium, Playwright appends a <style> element to the page
      // before each screenshot, which the policy blocks.
      if (browserName !== "chromium" && testInfo.tags.includes("@screenshot")) {
        return;
      }

      expect(violations).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
