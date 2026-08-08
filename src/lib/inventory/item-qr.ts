import { randomBytes } from "crypto";

/**
 * Item QR labels.
 *
 * The label is a shelf sticker, so it is readable by anyone standing at the
 * shelf — it is not a secret and is not treated as one. It identifies *what*
 * is being taken; *who* is taking it comes from the signed-in session on the
 * phone that scanned it. Nothing happens without that session, so a
 * photographed label on its own achieves nothing.
 */

const ITEM_PREFIX = "ark_itm_";

export function generateItemQrToken(): string {
  return `${ITEM_PREFIX}${randomBytes(12).toString("base64url")}`;
}

export function isItemQrToken(value: string): boolean {
  return value.trim().startsWith(ITEM_PREFIX);
}

/**
 * The URL encoded into the label.
 *
 * A full URL rather than a bare token so a phone's own camera opens Archon
 * directly — the person does not have to remember to open the app first, and
 * anyone not signed in lands on the login page and arrives here afterwards.
 */
export function itemQrUrl(appUrl: string, orgSlug: string, token: string): string {
  return `${appUrl.replace(/\/$/, "")}/${orgSlug}/inventory/take/${token}`;
}

/**
 * Pull a token out of whatever the scanner produced.
 *
 * The in-app camera may read the full URL from the label, or a bare token if
 * somebody generated their own. Both are accepted.
 */
export function extractItemToken(scanned: string): string | null {
  const value = scanned.trim();
  if (!value) return null;

  if (isItemQrToken(value)) return value;

  const match = value.match(/\/inventory\/take\/(ark_itm_[A-Za-z0-9_-]+)/);
  return match ? match[1] : null;
}
