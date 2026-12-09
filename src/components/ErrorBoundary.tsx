import { Component, type ErrorInfo, type ReactNode } from "react";

import { APP_NAME } from "../constants";
import { ui } from "../uiStyles";
import { logClientError } from "../utils/diagnostics";

type ErrorBoundaryProps = {
  children: ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
};

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void logClientError(
      "react.errorBoundary",
      `${error.name}: ${error.message} | ${info.componentStack ?? ""}`,
    );
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className={ui.appFrame}>
          <div className={`${ui.appPanel} ${ui.errorPanel}`} role="alert">
            <span className={ui.errorTitle}>{APP_NAME} failed to render</span>
            <span className={ui.errorCopy}>
              Please open About and copy diagnostics after restarting.
            </span>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
