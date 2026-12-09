// SPDX-FileCopyrightText: Copyright 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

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

test("a locked down console loads nothing from arbitrary servers", async ({
  page,
  network,
}) => {
  const clients = [{ ...DEFAULT_OAUTH2_CLIENTS[0], logo_uri: LOGO_URI }];
  network.use(oauth2ClientsList(clients), oauth2ClientDetail(clients));
  await injectConfig(page, { serverName: SERVER_NAME, lockedDown: true });

  const requested: URL[] = [];
  page.on("request", (request) => requested.push(new URL(request.url())));

  await loginAs(page);

  // The application appears both in the list and in the detail drawer.
  await page.goto(`/devices/applications/${clientId(clients, 0)}`);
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
  await expect(detail.getByText("admin@matrix.org")).toBeHidden();

  const hosts = requested.map((url) => url.hostname);
  expect(hosts).not.toContain("logos.example.net");
  expect(hosts).not.toContain("matrix.org");
});

const LOCKED_DOWN_ENV = {
  LOCKED_DOWN: "true",
  SERVER_NAME,
  SYNAPSE_API_ROOT: SYNAPSE_ROOT,
  MAS_API_ROOT: MAS_ROOT,
};

/**
 * The policy nginx sends for `env`: the one in `security_headers.conf`, with
 * the variables `configure-csp.sh` defines.
 */
const containerCsp = (env: Record<string, string>): string => {
  const generated = join(mkdtempSync(join(tmpdir(), "csp-")), "csp.conf");
  const { status, stderr } = spawnSync(
    "sh",
    [
      fileURLToPath(new URL("../../docker/configure-csp.sh", import.meta.url)),
      generated,
    ],
    { encoding: "utf8", env: { PATH: process.env["PATH"], ...env } },
  );
  if (status !== 0) throw new Error(`configure-csp.sh failed: ${stderr}`);
  const variables = new Map(
    Array.from(
      readFileSync(generated, "utf8").matchAll(
        /map "" \$(\w+) \{ default "([^"]*)"; \}/g,
      ),
      ([, name, value]) => [name, value],
    ),
  );

  const conf = readFileSync(
    new URL("../../docker/security_headers.conf", import.meta.url),
    "utf8",
  );
  const csp = /add_header Content-Security-Policy "([^"]+)"/.exec(conf)?.[1];
  if (!csp) throw new Error("No Content-Security-Policy in the nginx config");
  return csp.replaceAll(/\$(\w+)/g, (_match, name: string) => {
    const value = variables.get(name);
    if (value === undefined) throw new Error(`configure-csp.sh left $${name}`);
    return value;
  });
};

test("a locked down console works under the policy the container sends", async ({
  page,
  network,
  baseURL,
}) => {
  const csp = containerCsp(LOCKED_DOWN_ENV);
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
      await route.fulfill({
        response,
        headers: { ...response.headers(), "content-security-policy": csp },
      });
    },
  );

  const login = await page.goto("/login");
  expect(await login?.headerValue("content-security-policy")).toBe(csp);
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

test("the container sends the policy in public/_headers unless locked down", () => {
  const headers = readFileSync(
    new URL("../../public/_headers", import.meta.url),
    "utf8",
  );
  expect(headers).toContain(`Content-Security-Policy: ${containerCsp({})}\n`);
});
