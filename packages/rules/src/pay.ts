/**
 * How to pay a trip-mate back: an Interac email, or a tag at a service whose public pay-me links carry nothing but the
 * tag. Only the tag is kept, and the link is always built here, so nobody can store a link to somewhere else. Bank
 * account and card numbers are refused.
 */

export const PAY_KINDS = ["interac", "paypal", "wise", "revolut"] as const;
export type PayKind = (typeof PAY_KINDS)[number];

export interface PayDetail {
  kind: PayKind;
  /** An email address for Interac; a tag for the others, without "@". */
  value: string;
}

export const PAY_LABEL: Record<PayKind, string> = { interac: "Interac e-Transfer", paypal: "PayPal.me", wise: "Wise", revolut: "Revolut" };
export const PAY_HINT: Record<PayKind, string> = {
  interac: "The email your bank deposits to",
  paypal: "Your PayPal.me name or link",
  wise: "Your Wisetag or link",
  revolut: "Your Revtag or link",
};

/** The hosts each service's links live on, and the path before the tag. */
const LINKS: Record<Exclude<PayKind, "interac">, { hosts: string[]; paths: RegExp; build: (tag: string) => string }> = {
  paypal: { hosts: ["paypal.me", "www.paypal.me", "paypal.com", "www.paypal.com"], paths: /^\/(?:paypalme\/)?([^/]+)\/?$/, build: (t) => `https://paypal.me/${t}` },
  wise: { hosts: ["wise.com", "www.wise.com"], paths: /^\/pay\/me\/([^/]+)\/?$/, build: (t) => `https://wise.com/pay/me/${t}` },
  revolut: { hosts: ["revolut.me", "www.revolut.me"], paths: /^\/([^/]+)\/?$/, build: (t) => `https://revolut.me/${t}` },
};

const EMAIL = /^[^\s@<>"',;:]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const TAG = /^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/;

/** Seven digits in a row, however they are spaced, is a card, account or phone number rather than a tag. */
const looksLikeAccount = (s: string) => /\d(?:[\s.-]?\d){6,}/.test(s) || /^[A-Z]{2}\d{2}[A-Z0-9\s]{8,}$/.test(s.trim());

/** What someone typed, checked and cut down to what is kept. `problem` is a sentence for the form. */
export function readPayDetail(kind: PayKind, typed: string): { value: string; problem: null } | { value: null; problem: string } {
  const text = typed.trim();
  const no = (problem: string) => ({ value: null, problem });
  if (kind === "interac") {
    if (!EMAIL.test(text) || text.length > 120) return no("Interac needs an email address.");
    return { value: text.toLowerCase(), problem: null };
  }
  const link = LINKS[kind];
  let tag = text.replace(/^@/, "");
  if (/[/:]/.test(text)) {
    let url: URL;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    } catch {
      return no(`That isn't a ${PAY_LABEL[kind]} link.`);
    }
    const at = url.protocol === "https:" && !url.username && !url.port && link.hosts.includes(url.hostname) ? link.paths.exec(url.pathname) : null;
    // paypal.com holds much more than pay-me links.
    if (!at || (url.hostname.endsWith("paypal.com") && !url.pathname.startsWith("/paypalme/"))) return no(`That isn't a ${PAY_LABEL[kind]} link.`);
    tag = at[1]!.replace(/^@/, "");
  }
  if (looksLikeAccount(tag)) return no("Don't put bank account, card or phone numbers here.");
  if (!TAG.test(tag)) return no(`That isn't a ${PAY_LABEL[kind]} tag.`);
  return { value: tag, problem: null };
}

/** The link to pay someone at, or null when there is none (Interac goes through your own bank). */
export function payLink(detail: PayDetail): string | null {
  return detail.kind === "interac" ? null : LINKS[detail.kind].build(encodeURIComponent(detail.value));
}
