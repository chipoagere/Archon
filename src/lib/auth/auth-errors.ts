/**
 * Human-readable rendering of Better-Auth client errors.
 *
 * The auth client returns `{ code, message, status }`, and a form that shows
 * only its own generic title ("Signup failed") throws away the sole piece of
 * information that identifies the fault. Worse, several of these failures are
 * not the user's fault at all and have completely different remedies — being
 * rate-limited, already having an account, and the server being misconfigured
 * are indistinguishable to someone staring at "Signup failed".
 *
 * Every branch therefore returns something actionable, and the fallback always
 * carries the status code so an unrecognised failure is still diagnosable from
 * a screenshot.
 */

export type AuthClientError = {
  code?: string;
  message?: string;
  status?: number;
  statusText?: string;
};

export type DescribedError = { title: string; description: string };

function matches(error: AuthClientError, ...needles: string[]): boolean {
  const haystack = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  return needles.some((needle) => haystack.includes(needle.toLowerCase()));
}

export function describeAuthError(
  error: AuthClientError,
  context: "signup" | "signin",
): DescribedError {
  // Rate limiting. Archon deliberately runs a tight budget on the credential
  // endpoints, which means anyone testing a fresh deployment will hit it — five
  // sign-up attempts in five minutes is easy to exceed while debugging.
  if (error.status === 429 || matches(error, "too many", "rate limit")) {
    return {
      title: "Too many attempts",
      description:
        context === "signup"
          ? "This deployment allows 5 sign-up attempts every 5 minutes. Wait five minutes and try again."
          : "This deployment allows 5 sign-in attempts per minute. Wait a minute and try again.",
    };
  }

  if (matches(error, "USER_ALREADY_EXISTS", "already exists", "already registered")) {
    return {
      title: "That email already has an account",
      description:
        "An earlier attempt may have succeeded even if it did not appear to. " +
        "Sign in instead, or use the password reset link.",
    };
  }

  if (matches(error, "INVALID_EMAIL_OR_PASSWORD", "invalid email or password")) {
    return {
      title: "Email or password is incorrect",
      description: "Check both and try again.",
    };
  }

  if (matches(error, "PASSWORD_TOO_SHORT", "password too short")) {
    return {
      title: "Password is too short",
      description: "Passwords must be at least 12 characters.",
    };
  }

  // An origin the server does not trust. Self-inflicted by configuration, and
  // invisible without saying so explicitly.
  if (error.status === 403 || matches(error, "invalid origin", "forbidden")) {
    return {
      title: "This origin was rejected by the server",
      description:
        "The deployment does not trust the address you are visiting it on. " +
        "Check BETTER_AUTH_URL and visit /api/health for the trusted list.",
    };
  }

  if (error.status && error.status >= 500) {
    return {
      title: "The server failed to handle the request",
      description:
        `${error.message || "Internal server error"} (HTTP ${error.status}). ` +
        "The stack trace is in the deployment's runtime logs.",
    };
  }

  return {
    title: context === "signup" ? "Signup failed" : "Login failed",
    description: error.message
      ? `${error.message}${error.status ? ` (HTTP ${error.status})` : ""}`
      : `The server rejected the request without giving a reason${
          error.status ? ` (HTTP ${error.status})` : ""
        }.`,
  };
}
