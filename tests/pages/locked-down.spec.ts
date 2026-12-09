// SPDX-FileCopyrightText: Copyright 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { drawer, heading, injectConfig } from "../helpers";
import { loginAs } from "../mocks/auth";
import {
  clientId,
  DEFAULT_DESTINATIONS,
  DEFAULT_OAUTH2_CLIENTS,
  destinationName,
  MAS_ROOT,
  SERVER_NAME,
  SYNAPSE_ROOT,
} from "../mocks/fixtures";
import { oauth2ClientDetail, oauth2ClientsList } from "../mocks/mas";
import { authorize } from "../mocks/matrix";
import { expect, test } from "../mocks/test";

const LOGO_URI = "https://logos.example.net/element.png";
const CLIENTS = [{ ...DEFAULT_OAUTH2_CLIENTS[0], logo_uri: LOGO_URI }];

test("a locked down console loads nothing from arbitrary servers", async ({
  page,
  network,
  baseURL,
}) => {
  network.use(oauth2ClientsList(CLIENTS), oauth2ClientDetail(CLIENTS));
  await injectConfig(page, { serverName: SERVER_NAME, lockedDown: true });

  const hosts = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    // `blob:` and `data:` URLs are minted by the page itself.
    if (url.protocol === "http:" || url.protocol === "https:") {
      hosts.add(url.hostname);
    }
  });

  await loginAs(page);

  // The application appears both in the list and in the detail drawer.
  await page.goto(`/devices/applications/${clientId(CLIENTS, 0)}`);
  await expect(
    page.getByRole("heading", { name: "Element Web", level: 3 }),
  ).toBeVisible();
  await expect(page.locator(`img[src="${LOGO_URI}"]`)).toHaveCount(0);

  await page.goto(
    `/federation/known-domains/${destinationName(DEFAULT_DESTINATIONS, 0)}`,
  );
  const detail = drawer(page, page.getByRole("link", { name: "Close" }));
  await expect(
    detail.getByRole("heading", { name: "matrix.org" }),
  ).toBeVisible();

  // The deployment's own servers, and the hosts of the ESS release check
  const allowed = new Set([
    new URL(baseURL ?? "").hostname,
    SERVER_NAME,
    new URL(SYNAPSE_ROOT).hostname,
    new URL(MAS_ROOT).hostname,
    "api.github.com",
    "docs.element.io",
  ]);
  expect([...hosts].filter((host) => !allowed.has(host))).toEqual([]);
});

test("a locked down console works under the locked down policy", async ({
  page,
  network,
  baseURL,
}) => {
  // What docker/configure-csp.sh sets for these API roots
  const imgSrc = "img-src 'self' blob: data:";
  const connectSrc = `connect-src 'self' ${new URL(SYNAPSE_ROOT).origin} ${new URL(MAS_ROOT).origin} https://api.github.com https://docs.element.io`;
  await injectConfig(page, {
    serverName: SERVER_NAME,
    synapseApiRoot: SYNAPSE_ROOT,
    masApiRoot: MAS_ROOT,
    lockedDown: true,
  });

  // The `csp` fixture fails the test on a violation. The sign-in flow runs
  // under the policy too, as it calls the OAuth 2.0 endpoints.
  network.use(authorize({ metaRefresh: true }));
  const appOrigin = baseURL && new URL(baseURL).origin;
  await page.route(
    (url) => url.origin === appOrigin,
    async (route) => {
      if (route.request().resourceType() !== "document") {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      const headers = response.headers();
      await route.fulfill({
        response,
        headers: {
          ...headers,
          "content-security-policy": (headers["content-security-policy"] ?? "")
            .replace(/img-src [^;]+/, imgSrc)
            .replace(/connect-src [^;]+/, connectSrc),
        },
      });
    },
  );

  const login = await page.goto("/login");
  const policy = await login?.headerValue("content-security-policy");
  expect(policy).toContain(`${imgSrc};`);
  expect(policy).toContain(`${connectSrc};`);
  await page.getByRole("button", { name: "Get started" }).click();
  await expect(page.getByRole("heading", heading("Dashboard"))).toBeVisible();
  await expect(page.getByText("Latest ESS version")).toBeVisible();

  for (const [path, title] of [
    ["/users", "Users"],
    ["/rooms", "Rooms"],
    ["/devices/applications", "Applications"],
    ["/federation/known-domains", "Federation"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", heading(title))).toBeVisible();
  }
});
