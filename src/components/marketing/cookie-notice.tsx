"use client";

import * as React from "react";
import Link from "next/link";

const STORAGE_KEY = "archon.cookie-notice.acknowledged";

/**
 * Cookie notice.
 *
 * Archon sets exactly one cookie — the session cookie that keeps you signed in.
 * That is a strictly necessary cookie under the ePrivacy Directive and GDPR
 * recital 32, so it needs no consent, and offering a "reject" button for it
 * would be dishonest: rejecting it means you cannot sign in.
 *
 * So this is a *notice*, not a consent gate. If analytics or any non-essential
 * cookie is ever added, this component must be replaced with real consent
 * management that blocks those cookies until the user opts in.
 */
export function CookieNotice() {
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    try {
      if (!window.localStorage.getItem(STORAGE_KEY)) setVisible(true);
    } catch {
      // Storage blocked — show the notice rather than assume acknowledgement.
      setVisible(true);
    }
  }, []);

  const acknowledge = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, new Date().toISOString());
    } catch {
      // Nothing to do — the notice reappears next visit, which is acceptable.
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div className="mk-cookie" role="region" aria-label="Cookie notice">
      <div className="mk-cookie-inner">
        <p>
          Archon uses one cookie, to keep you signed in. There is no analytics, advertising or
          third-party tracking of any kind.{" "}
          <Link href="/legal/cookies">How we use cookies</Link>
        </p>
        <button type="button" className="mk-btn mk-btn-primary" onClick={acknowledge}>
          Got it
        </button>
      </div>
    </div>
  );
}
