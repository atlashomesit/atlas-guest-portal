import { useState } from "react";
import { postPlatformComplaint } from "@/api/platformComplaints";
import { useTranslation } from "@/hooks/useTranslation";
import { getMarketplaceSupportEmail, isMarketplaceSite } from "@/tenant/displayBrand";
import { messageFromApiResponse } from "@/utils/serverErrorFromResponse";
import { guestErrorText } from "@/utils/serverReason";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";

/** GUEST-200/206: a complaint about atlastays.com goes to the Atlas team and gets a ticket number. */
export default function ComplaintContact({ marketplace }: { marketplace?: boolean } = {}) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: "", email: "", description: "" });
  const [ticket, setTicket] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const isMarketplace = marketplace ?? isMarketplaceSite();
  if (!isMarketplace) return null;
  const email = getMarketplaceSupportEmail();

  const change = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      const response = await postPlatformComplaint({ kind: "complaint", ...form });
      if (!response.ok) {
        setError(await messageFromApiResponse(response));
        return;
      }
      setTicket(((await response.json()) as { ticketReference: string }).ticketReference);
    } catch (err) {
      setError(guestErrorText(err, "We couldn't send your message right now. Please try again or call us."));
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      id="complaint"
      aria-labelledby="complaint-heading"
      className="mx-4 sm:mx-auto my-6 sm:my-8 max-w-2xl space-y-3 rounded-2xl border border-border-subtle bg-bg-surface p-5"
      data-testid="complaint-contact"
    >
      <h2 id="complaint-heading" className="text-xl font-bold text-text-primary">
        {t("marketplaceLegal.complaintTitle")}
      </h2>
      <p className="text-sm text-text-muted">{t("marketplaceLegal.complaintPromise")}</p>
      {ticket ? (
        <p role="status" className="font-semibold text-text-primary">
          {t("marketplaceLegal.complaintTicket", { ticket })}
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <label htmlFor="complaint-name" className="block text-sm font-semibold text-text-primary">{t("contactUs.nameLabel")}</label>
          <Input id="complaint-name" name="name" type="text" value={form.name} onChange={change} required maxLength={200} />
          <label htmlFor="complaint-email" className="block text-sm font-semibold text-text-primary">{t("checkout.email")}</label>
          <Input id="complaint-email" name="email" type="email" value={form.email} onChange={change} required maxLength={256} />
          <label htmlFor="complaint-description" className="block text-sm font-semibold text-text-primary">{t("contactUs.messageLabel")}</label>
          <Input as="textarea" id="complaint-description" name="description" rows={5} value={form.description} onChange={change} required maxLength={4000} />
          {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
          <Button type="submit" disabled={sending} className="w-full sm:w-auto min-h-[44px]">{t("contactUs.sendMessage")}</Button>
        </form>
      )}
      <p className="text-sm text-text-muted">{t("marketplaceLegal.complaintEmailUs")}</p>
      <a className="inline-flex min-h-[44px] items-center font-semibold text-cta-primary break-all hover:underline" href={`mailto:${email}`}>
        {email}
      </a>
    </section>
  );
}
