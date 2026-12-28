export interface CustomWelcomePoliciesData {
  enabled?: boolean;
  title?: string | null;
  body?: string | null;
  includesWifi?: boolean;
}

/**
 * NOTIF-219: Clean, scannable host-authored welcome, house policies & caretaker contacts card
 * rendered on the tokenized guest booking page (/booking/:id) for active stays only.
 * Hidden whenever disabled, absent, blank, or cancelled.
 */
export default function CustomWelcomePoliciesCard({
  policies,
}: {
  policies?: CustomWelcomePoliciesData | null;
}) {
  if (!policies || policies.enabled === false) return null;
  const trimmedBody = policies.body?.trim();
  if (!trimmedBody) return null;

  const heading = policies.title?.trim() || "Important Stay Policies & Contacts";

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface p-5 min-w-0 max-w-full overflow-hidden"
      data-testid="custom-welcome-policies-card"
      aria-labelledby="custom-welcome-policies-title"
    >
      <h2
        id="custom-welcome-policies-title"
        className="text-sm font-semibold text-text-primary mb-3"
      >
        {heading}
      </h2>
      <div
        className="text-sm text-text-primary leading-relaxed whitespace-pre-wrap break-words"
        data-testid="custom-welcome-policies-body"
      >
        {trimmedBody}
      </div>
    </section>
  );
}
