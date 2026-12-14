// SPDX-FileCopyrightText: Copyright 2025 New Vector Ltd.
// SPDX-FileCopyrightText: Copyright 2025, 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import { useMutation, useQueryErrorResetBoundary } from "@tanstack/react-query";
import {
  useCanGoBack,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  ErrorIcon,
  SignOutIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";
import { Button, InlineSpinner, Text } from "@vector-im/compound-web";
import cx from "classnames";
import { useCallback, useLayoutEffect } from "react";
import { defineMessage, FormattedMessage, useIntl } from "react-intl";
import * as v from "valibot";

import { ButtonLink } from "@/components/link";
import type { InvalidConfigError } from "@/config";
import { LocalizedError } from "@/errors";
import * as messages from "@/messages";
import { revokeSession, useAuthStore } from "@/stores/auth";
import { formatBreadcrumbs } from "@/utils/breadcrumbs";

import styles from "./errors.module.css";

function RenderError({ error }: { error: unknown }) {
  if (error instanceof LocalizedError) {
    // The cause is a sibling rather than a child: it renders a `Text`, which is
    // a paragraph, and paragraphs don't nest.
    return (
      <>
        <Text title={error.stack}>
          <FormattedMessage
            {...error.localizedMessage}
            values={error.localizedValues}
          />
        </Text>
        {error.cause && <RenderError error={error.cause} />}
      </>
    );
  }

  if (error instanceof Error) {
    return (
      <>
        <Text title={error.stack}>
          <FormattedMessage
            id="pages.generic_error.technical_details.item"
            description="Technical details for the error, showing the error name and message"
            defaultMessage="{name}: {message}"
            values={{ name: error.name, message: error.message }}
          />
        </Text>
        {error.cause && <RenderError error={error.cause} />}
      </>
    );
  }

  if (typeof error === "object") {
    let stringified;
    try {
      stringified = JSON.stringify(error);
    } catch (error) {
      console.error("Failed to stringify error", error);
    }
    // The generated API clients substitute `{}` for an empty error body, which
    // stringifies to something the reader can do nothing with.
    if (
      stringified === undefined ||
      stringified === "{}" ||
      stringified === "null"
    ) {
      return (
        <Text>
          <FormattedMessage
            id="errors.no_details"
            description="Shown in place of the technical details when the error carries no information at all, typically an error response with an empty body"
            defaultMessage="The server returned an error with no details."
          />
        </Text>
      );
    }

    return <Text>{stringified}</Text>;
  }

  // oxlint-disable-next-line typescript/no-base-to-string -- intentional fallback for unknown error types
  return <Text>{String(error)}</Text>;
}

function GenericError({ error, reset }: ErrorComponentProps) {
  const queryReset = useQueryErrorResetBoundary();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const navigate = useNavigate();

  const { credentials, clear } = useAuthStore();
  const loggedIn = !!credentials;

  const { mutate: signOut, isPending: isSigningOut } = useMutation({
    mutationFn: async () => {
      if (!credentials) {
        return;
      }

      if (credentials.static) {
        throw new Error("Cannot sign out of a static credential");
      }

      await revokeSession(credentials);
    },

    onSettled: async () => {
      await clear();
      await navigate({ reloadDocument: true });
    },
  });

  const onSignOutClick = useCallback(() => {
    queryReset.reset();
    signOut();
  }, [signOut, queryReset]);

  const goBack = useCallback(() => {
    queryReset.reset();
    router.history.back();
  }, [router, queryReset]);

  const onResetClick = useCallback(() => {
    queryReset.reset();
    reset();
    router.invalidate();
  }, [reset, queryReset, router]);

  return (
    <section className={styles["error-page"]}>
      <header className={styles["page-heading"]}>
        <div className={styles["icon"]}>
          <ErrorIcon />
        </div>

        <div className={styles["header"]}>
          <h1 className={styles["title"]}>
            <FormattedMessage
              id="pages.generic_error.title"
              defaultMessage="An unexpected error occurred"
              description="Title of the generic error page"
            />
          </h1>
          <p className={styles["text"]}>
            <FormattedMessage
              id="pages.generic_error.text"
              defaultMessage="This may be the result of a bug or failing to reach the homeserver. You can retry loading the page, go back to the previous page, or reset everything and go back to the homepage."
              description="Text of the generic error page"
            />
          </p>
        </div>
      </header>

      <section className={styles["technical-details"]}>
        <RenderError error={error} />
      </section>

      <Button kind="primary" onClick={onResetClick}>
        <FormattedMessage {...messages.actionRetry} />
      </Button>
      {loggedIn && (
        <Button
          disabled={isSigningOut}
          kind="secondary"
          destructive
          onClick={onSignOutClick}
          Icon={isSigningOut ? undefined : SignOutIcon}
        >
          {isSigningOut && <InlineSpinner />}
          <FormattedMessage
            id="pages.generic_error.sign_out_and_reload"
            defaultMessage="Sign out and reload"
            description="When an unxpected error happen, one option is to try to sign out the account and reload the page"
          />
        </Button>
      )}
      {canGoBack ? (
        <Button kind="secondary" onClick={goBack} Icon={ArrowLeftIcon}>
          <FormattedMessage {...messages.actionGoBack} />
        </Button>
      ) : (
        <ButtonLink kind="secondary" to="/" Icon={ArrowLeftIcon}>
          <FormattedMessage
            id="pages.generic_error.go_home"
            defaultMessage="Go home"
            description="When an unxpected error happen, one option is to go back to the homepage"
          />
        </ButtonLink>
      )}
    </section>
  );
}

const productTitle = defineMessage({
  id: "product.title",
  defaultMessage: "Element Admin",
  description: "The main name of the admin console",
});

const invalidConfigTitle = defineMessage({
  id: "pages.invalid_config.document_title",
  defaultMessage: "Invalid configuration",
  description:
    "Title of the browser tab when the configuration of the deployment is invalid",
});

/**
 * Shown in place of the whole app when the injected configuration is invalid.
 * It renders outside the router, so it sets the document title itself.
 */
function InvalidConfig({ error }: { error: InvalidConfigError }) {
  const intl = useIntl();

  useLayoutEffect(() => {
    document.querySelector("title[data-temp-title]")?.remove();
  }, []);

  return (
    <main className={styles["error-page"]}>
      <title>
        {formatBreadcrumbs(intl, [
          { message: productTitle },
          { message: invalidConfigTitle },
        ])}
      </title>

      <header className={styles["page-heading"]}>
        <div className={styles["icon"]}>
          <ErrorIcon />
        </div>

        <div className={styles["header"]}>
          <h1 className={styles["title"]}>
            <FormattedMessage
              id="pages.invalid_config.title"
              defaultMessage="The configuration of this deployment is invalid"
              description="Title of the page shown instead of the app when the configuration injected by the deployment is invalid"
            />
          </h1>
          <p className={styles["text"]}>
            <FormattedMessage
              id="pages.invalid_config.text"
              defaultMessage="Element Admin can't start until the administrator of this deployment fixes the problems below."
              description="Text of the page shown instead of the app when the configuration injected by the deployment is invalid, followed by the list of problems"
            />
          </p>
        </div>
      </header>

      <ul className={cx(styles["technical-details"], styles["issues"])}>
        {error.issues.map((issue, index) => {
          const path = v.getDotPath(issue);
          return (
            <Text as="li" key={index}>
              {path === null ? (
                issue.message
              ) : (
                <FormattedMessage
                  id="pages.invalid_config.issue"
                  defaultMessage="{path}: {message}"
                  description="One problem in the configuration: the configuration key it is about, and the technical (English) explanation"
                  values={{ path: <code>{path}</code>, message: issue.message }}
                />
              )}
            </Text>
          );
        })}
      </ul>
    </main>
  );
}

export { GenericError, InvalidConfig };
