// SPDX-FileCopyrightText: Copyright 2025 New Vector Ltd.
// SPDX-FileCopyrightText: Copyright 2025, 2026 Element Creations Ltd.
//
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial

import {
  CheckIcon,
  CloseIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";
import { InlineSpinner } from "@vector-im/compound-web";
import { useCallback } from "react";
import {
  type DefaultToastOptions,
  resolveValue,
  type Toast as ToastContext,
  useToaster,
} from "react-hot-toast/headless";

import styles from "./toast.module.css";

const TOAST_OPTIONS: DefaultToastOptions = {
  success: {
    icon: <CheckIcon />,
  },
  error: {
    icon: <CloseIcon />,
  },
  loading: {
    icon: <InlineSpinner />,
  },
};

const Toast = ({ t }: { t: ToastContext }) => (
  <div
    className={styles["root"]}
    data-state={t.visible ? "visible" : "hidden"}
    {...t.ariaProps}
  >
    {t.icon}
    <div className={styles["message"]}>{resolveValue(t.message, t)}</div>
  </div>
);

interface ToastWrapperProps {
  t: ToastContext;
  offset: number;
  onHeightUpdate: (id: string, height: number) => void;
}

const ToastWrapper = ({ t, offset, onHeightUpdate }: ToastWrapperProps) => {
  const { id } = t;
  // Stacking offsets are computed from the heights reported here
  const ref = useCallback(
    (el: HTMLDivElement) => {
      const observer = new ResizeObserver(() =>
        onHeightUpdate(id, el.getBoundingClientRect().height),
      );
      observer.observe(el);
      return () => observer.disconnect();
    },
    [id, onHeightUpdate],
  );

  return (
    <div
      ref={ref}
      className={styles["wrapper"]}
      data-active={t.visible || undefined}
      style={{ transform: `translateY(${-offset}px)` }}
    >
      <Toast t={t} />
    </div>
  );
};

export const Toaster = () => {
  const { toasts, handlers } = useToaster(TOAST_OPTIONS);

  return (
    <div
      className={styles["toaster"]}
      onMouseEnter={handlers.startPause}
      onMouseLeave={handlers.endPause}
    >
      {toasts.map((t) => (
        <ToastWrapper
          key={t.id}
          t={t}
          offset={handlers.calculateOffset(t)}
          onHeightUpdate={handlers.updateHeight}
        />
      ))}
    </div>
  );
};
