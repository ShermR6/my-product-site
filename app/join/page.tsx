// The address in an organization invite. Signs the person in first if needed,
// then hands over to the web app's own page, which shows and accepts it.
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join an organization", robots: { index: false, follow: false } };

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(raw) ? raw : "";
  const page = `/app/join?token=${token}`;
  const session = await getServerSession(authOptions);
  redirect(session?.user?.email ? page : `/login?callbackUrl=${encodeURIComponent(page)}`);
}
