// Server only: emails an organization invite.

import { Resend } from "resend";

type Fresh = { token: string; email: string; role: string; org_name: string; inviter: string; expires_at: string } & Record<string, unknown>;

/** A name as one line of a sensible length: people can call themselves anything. */
const line = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 80);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Send the invite and answer with what the page may know: the link, and whether the email went. */
export async function deliverInvite(made: Fresh) {
  const { token, org_name, inviter: by, ...invite } = made;
  const org = line(org_name), inviter = line(by);
  const base = process.env.NEXTAUTH_URL ?? "https://finalpingapp.com";
  const link = `${base}/join?token=${encodeURIComponent(token)}`;
  let emailed = false;
  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: "FinalPing <support@finalpingapp.com>",
      to: invite.email,
      subject: `${inviter} invited you to ${org} on FinalPing`,
      html: html(esc(inviter), esc(org), esc(invite.email), link),
      text: `${inviter} invited you to ${org} on FinalPing, which tells you when its aircraft are inbound and when they land.\n\nAccept: ${link}\n\nSign in, or create an account, with ${invite.email}. The link works for 7 days. If you weren't expecting this, you can ignore it.`,
    });
    emailed = !error;
    if (error) console.error("Org invite email failed:", error.name);
  } catch (e) {
    console.error("Org invite email failed:", e instanceof Error ? e.name : "unknown");
  }
  return { ...invite, link, emailed };
}

function html(inviter: string, org: string, email: string, link: string) {
  return `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;background:#0a0a0a;color:#fafafa;border-radius:12px;">
      <div style="font-size:20px;font-weight:700;margin-bottom:28px;">FinalPing</div>
      <p style="font-size:17px;font-weight:700;margin:0 0 12px;">${inviter} invited you to ${org}</p>
      <p style="font-size:14px;color:#d4d4d4;line-height:1.7;margin:0 0 24px;">
        ${org} uses FinalPing to know when its aircraft are inbound and when they land. Join to see the live map and get the alerts you want on your own phone or email.
      </p>
      <a href="${link}" style="display:inline-block;padding:12px 24px;background:#ffffff;color:#0a0a0a;font-weight:700;border-radius:999px;text-decoration:none;font-size:14px;">Accept the invite</a>
      <p style="font-size:13px;color:#a3a3a3;line-height:1.7;margin:24px 0 0;">Sign in, or create an account, with ${email}. It costs you nothing. The link works for 7 days.</p>
      <p style="font-size:12px;color:#737373;margin:16px 0 0;">If you weren&#39;t expecting this, you can ignore it.</p>
    </div>`;
}
