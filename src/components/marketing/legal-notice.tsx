/**
 * Placeholder banner for the legal pages.
 *
 * These documents are drafted to be accurate about how Archon actually works,
 * which is the hard part — but they are not legal advice and they contain
 * details only the operating entity can fill in. The banner exists so that an
 * unfinished policy cannot be published by accident: it is loud, it is at the
 * top, and removing it is a deliberate act.
 */
export function LegalPlaceholderNotice() {
  return (
    <div className="mk-legal-callout" role="note">
      <p>
        <strong>Before publishing:</strong> replace every{" "}
        <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.85em" }}>[BRACKETED]</code>{" "}
        value with your operating entity&rsquo;s details, and have a qualified lawyer in your
        jurisdiction review this document. It describes Archon&rsquo;s actual behaviour accurately,
        but it is not legal advice and it has not been reviewed by a lawyer. Delete this notice once
        both are done.
      </p>
    </div>
  );
}

export function LegalMeta({ updated }: { updated: string }) {
  return <p className="mk-legal-meta">Last updated {updated}</p>;
}
