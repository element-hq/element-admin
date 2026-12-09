// SPDX-FileCopyrightText: Copyright 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { drawer, injectConfig } from "../helpers";
import { loginAs } from "../mocks/auth";
import {
  clientId,
  DEFAULT_DESTINATIONS,
  DEFAULT_OAUTH2_CLIENTS,
  destinationName,
  SERVER_NAME,
} from "../mocks/fixtures";
import { oauth2ClientDetail, oauth2ClientsList } from "../mocks/mas";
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
