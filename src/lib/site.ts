/** The public address of this app, for links inside emails and texts. */
export function siteUrl(): string {
  const explicit = process.env.PUBLIC_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

/** Online booking page; with a lead id it opens that person's booking (confirm or change it). */
export function bookingLink(leadId?: string): string {
  return `${siteUrl()}/book${leadId ? `?lead=${encodeURIComponent(leadId)}` : ""}`;
}
