// The homepage: what FinalPing does, one section per feature.
// Static markup, rendered on the server; the hero globe is the one client piece.

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight, Check, Mail, MessageSquare, Moon, Plus,
} from "lucide-react";
import ChannelIcon from "../app/_components/ChannelIcon";
import "../home.css";
import HeroGlobe from "./HeroGlobe";

const ALERT_ROWS = [
  { title: "Landing", sub: "Aircraft lands at or near the airport", on: true },
  { title: "Takeoff", sub: "Aircraft departs from the airport", on: true },
  { title: "2 nm alert", sub: "Aircraft within 2 nautical miles", on: true },
  { title: "5 nm alert", sub: "Aircraft within 5 nautical miles", on: true },
  { title: "10 nm alert", sub: "Aircraft within 10 nautical miles", on: true },
  { title: "20 nm alert", sub: "Aircraft within 20 nautical miles", on: false },
];

// The same marks as the web app's Integrations page (ChannelIcon).
const CHANNELS = [
  { type: "discord", name: "Discord", desc: "Post to a channel via webhook" },
  { type: "email", name: "Email", desc: "Alert emails to any address" },
  { type: "sms", name: "SMS", desc: "Text alerts to any phone number" },
  { type: "slack", name: "Slack", desc: "Post to a Slack channel" },
  { type: "teams", name: "Microsoft Teams", desc: "Send to a Teams channel" },
  { type: "google_chat", name: "Google Chat", desc: "Post to a Google Chat space" },
  { type: "telegram", name: "Telegram", desc: "Send to a bot or channel" },
  { type: "webhook", name: "Webhook", desc: "POST alert data to any endpoint" },
];

const LOG_ROWS = [
  { what: "N172AK · 5 nm from KDTO", how: "Discord, Email, SMS · 14:04" },
  { what: "N172AK · 10 nm from KDTO", how: "Discord, Email · 14:02" },
  { what: "N7678W · landed at KDTO", how: "Discord, Email · 11:37" },
  { what: "N64423 · 5 nm from KDTO", how: "Held · quiet hours · 05:12", held: true },
];

const CREW = [
  { mark: "CI", who: "Chief instructor", gets: "Every aircraft, every alert", role: "Owner", email: true, text: false },
  { mark: "DS", who: "Dispatch", gets: "Landings and takeoffs", role: "Admin", email: true, text: true },
  { mark: "LC", who: "Line crew", gets: "5 nm and 2 nm, by text", role: "Member", email: false, text: true },
  { mark: "SI", who: "Instructor", gets: "N172AK and N64423 only", role: "Member", email: false, text: true },
];

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="fh-list">
      {items.map((item) => (
        <li key={item}>
          <Check size={17} strokeWidth={3} aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span className={`fh-toggle ${on ? "" : "off"}`}>
      {on ? "On" : "Off"}
      <i aria-hidden="true" />
    </span>
  );
}

export default function HomePage() {
  return (
    <div className="fp-home">
      {/* ── Hero ── */}
      <section className="fh-hero">
        <div className="fh-wrap">
          <p className="fh-eyebrow">For flight schools, clubs and FBOs</p>
          <h1>
            Know when your aircraft is <em>on final</em>
          </h1>
          <p className="fh-lede">
            FinalPing watches your tail numbers and tells everyone who needs to know as they close in on your airport,
            then again when they land.
          </p>
          <div className="fh-actions">
            <Link href="/app" className="fh-btn primary">
              Open the web app
              <ArrowRight size={16} strokeWidth={2.5} aria-hidden="true" />
            </Link>
            <Link href="/pricing" className="fh-btn ghost">View pricing</Link>
          </div>

          <HeroGlobe />
        </div>
      </section>

      {/* ── 1 · Distance alerts ── */}
      <section className="fh-section">
        <div className="fh-wrap fh-split">
          <div className="fh-copy">
            <p className="fh-eyebrow">Distance alerts</p>
            <h2>Know before the wheels touch.</h2>
            <p className="fh-body">
              Pick the distances that matter and FinalPing fires an alert at each one as your aircraft closes in, then
              again when it lands or takes off.
            </p>
            <Bullets items={[
              "Alert rings at the distances you choose",
              "Different distances for each aircraft",
              "About 30 seconds from detection to alert",
            ]} />
          </div>
          <div className="fh-art" aria-hidden="true">
            <div className="fh-card">
              <div className="fh-card-head">
                <span className="fh-card-title">Alert settings</span>
                <span className="fh-card-meta">N172AK · KDTO</span>
              </div>
              {ALERT_ROWS.map((r) => (
                <div key={r.title} className={`fh-row ${r.on ? "" : "off"}`}>
                  <div>
                    <div className="fh-row-title">{r.title}</div>
                    <div className="fh-row-sub">{r.sub}</div>
                  </div>
                  <Toggle on={r.on} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── 2 · Channels ── */}
      <section className="fh-section alt">
        <div className="fh-wrap fh-split flip">
          <div className="fh-copy">
            <p className="fh-eyebrow">Integrations</p>
            <h2>Alerts go where you already are.</h2>
            <p className="fh-body">
              Connect the channels you actually check. When an aircraft crosses a ring, every one of them fires at
              once, or you choose which alerts go to which channel.
            </p>
            <p className="fh-fine">Every channel is included: Discord, email, Slack, Microsoft Teams, Google Chat, Telegram, text messages and webhooks.</p>
          </div>
          <div className="fh-art">
            <div className="fh-channels">
              {CHANNELS.map((c) => (
                <div key={c.name} className="fh-channel">
                  <ChannelIcon type={c.type} size={22} />
                  <div className="fh-channel-name">{c.name}</div>
                  <div className="fh-channel-desc">{c.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── 3 · Watchlist ── */}
      <section className="fh-section">
        <div className="fh-wrap fh-split">
          <div className="fh-copy">
            <p className="fh-eyebrow">Watchlist</p>
            <h2>Watch your tails, not the whole sky.</h2>
            <p className="fh-body">
              Add an aircraft by tail number and FinalPing follows only that one. No scrolling a radar looking for it,
              and no alerts for traffic you do not care about.
            </p>
            <Bullets items={[
              "Look up by tail number",
              "Live distance, speed and altitude for each one",
              "Up to 15 aircraft on one plan",
            ]} />
          </div>
          <div className="fh-art" aria-hidden="true">
            <div className="fh-card" style={{ gap: 8 }}>
              <div className="fh-card-head" style={{ paddingBottom: 10 }}>
                <span className="fh-card-title">Aircraft</span>
                <span className="fh-card-meta">3 of 15 used</span>
              </div>
              <div className="fh-row">
                <div className="fh-ac">
                  <span className="fh-mark live" />
                  <div><div className="fh-tail">N172AK</div><div className="fh-row-sub">Alerts at 10, 5 and 2 nm</div></div>
                </div>
                <span className="fh-tag live">Inbound · 3.4 nm</span>
              </div>
              <div className="fh-row">
                <div className="fh-ac">
                  <span className="fh-mark" />
                  <div><div className="fh-tail">N64423</div><div className="fh-row-sub">Alerts at 5 and 2 nm</div></div>
                </div>
                <span className="fh-tag">Airborne · 22 nm</span>
              </div>
              <div className="fh-row">
                <div className="fh-ac">
                  <span className="fh-mark ring" />
                  <div><div className="fh-tail">N7678W</div><div className="fh-row-sub">Alerts at 10, 5 and 2 nm</div></div>
                </div>
                <span className="fh-tag">On the ground</span>
              </div>
              <div className="fh-add">
                <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                Add a tail number
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 4 · Live map ── */}
      <section className="fh-section alt">
        <div className="fh-wrap fh-center">
          <p className="fh-eyebrow">Live map</p>
          <h2>See the whole approach.</h2>
          <p className="fh-body">
            Your airport, your alert rings and every aircraft on your watchlist. Each one shows how fresh its last
            position is, so you never mistake an old fix for a live one.
          </p>
          <div className="fh-shot">
            <Image
              src="/home/live-map.png" width={1393} height={793} unoptimized
              sizes="(max-width: 1040px) 100vw, 980px"
              alt="The FinalPing live map around Dallas-Fort Worth: alert rings at 2, 5 and 10 nautical miles around the airport, and the approach steps 10 nm, 5 nm, 2 nm and Landed underneath."
            />
          </div>
        </div>
      </section>

      {/* ── 5 · Always on ── */}
      <section className="fh-section">
        <div className="fh-wrap fh-split flip">
          <div className="fh-copy">
            <p className="fh-eyebrow">Always on</p>
            <h2>Quiet until it matters.</h2>
            <p className="fh-body">
              FinalPing keeps watching from the cloud, with nothing left open on your computer or phone. Set quiet
              hours and it holds its tongue overnight, then picks back up in the morning on its own.
            </p>
            <Bullets items={[
              "Nothing to install or keep running",
              "Quiet hours you set once",
              "A log of every alert that went out",
            ]} />
          </div>
          <div className="fh-art fh-stack" aria-hidden="true">
            <div className="fh-card fh-quiet">
              <div className="fh-quiet-id">
                <span className="fh-tile"><Moon size={22} strokeWidth={2} /></span>
                <div>
                  <div className="fh-row-title" style={{ fontSize: 15 }}>Quiet hours</div>
                  <div className="fh-row-sub" style={{ fontSize: 13 }}>23:00 to 06:00, every night</div>
                </div>
              </div>
              <Toggle on />
            </div>
            <div className="fh-card fh-log">
              <div className="fh-card-title">Logs</div>
              {LOG_ROWS.map((r) => (
                <div key={r.what} className={`fh-log-row ${r.held ? "held" : ""}`}>
                  <b>{r.what}</b>
                  <span>{r.how}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── 6 · Ground Station ── */}
      <section className="fh-section alt">
        <div className="fh-wrap fh-split">
          <div className="fh-copy">
            <p className="fh-eyebrow">Ground Station</p>
            <h2>Your own receiver. Under 10 seconds.</h2>
            <p className="fh-body">
              Plug a FinalPing Ground Station in near your airport and it hears aircraft directly instead of waiting on
              the cloud feed. Alerts that took about 30 seconds arrive in under 10, and the map shows exactly how far
              your antenna reaches.
            </p>
            <Link href="/groundstationkit" className="fh-btn ghost small">
              See the Ground Station Kit
              <ArrowRight size={15} strokeWidth={2.5} aria-hidden="true" />
            </Link>
          </div>
          <div className="fh-art">
            <div className="fh-card fh-gs">
              <Image
                className="fh-shot-img"
                src="/home/receiver-range.png" width={1392} height={627} unoptimized
                sizes="(max-width: 1040px) 100vw, 520px"
                alt="Receiver range in the FinalPing web app: how far the antenna hears in each direction, best 21.4 nm to the north, with all 36 bearings mapped."
              />
              <div className="fh-compare">
                <div>
                  <div className="fh-compare-label"><span>Cloud feed</span><span className="fh-mono">about 30 s</span></div>
                  <span className="fh-meter" />
                </div>
                <div>
                  <div className="fh-compare-label strong"><span>Ground Station</span><span className="fh-mono">under 10 s</span></div>
                  <span className="fh-meter fast" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 7 · Organization ── */}
      <section className="fh-section">
        <div className="fh-wrap fh-split flip">
          <div className="fh-copy">
            <p className="fh-eyebrow">Your organization</p>
            <h2>One aircraft inbound. The whole crew knows.</h2>
            <p className="fh-body">
              Invite your instructors, dispatchers and line crew by email. Everyone shares the same aircraft, map and
              history, and each person chooses which alerts reach their own phone.
            </p>
            <Bullets items={[
              "As many people as you have, at no extra charge",
              "Admins run the setup, members just look",
              "Everyone picks their own aircraft and events",
            ]} />
            <Link href="/pricing" className="fh-btn ghost small">
              See the plan
              <ArrowRight size={15} strokeWidth={2.5} aria-hidden="true" />
            </Link>
          </div>
          <div className="fh-art" aria-hidden="true">
            <div className="fh-card" style={{ gap: 6 }}>
              <div className="fh-card-head" style={{ paddingBottom: 10 }}>
                <span className="fh-card-title">People</span>
                <span className="fh-card-meta">Your flight school</span>
              </div>
              {CREW.map((p) => (
                <div key={p.who} className="fh-duty-row">
                  <span className="fh-person">
                    <span className="fh-avatar">{p.mark}</span>
                    <span><span className="fh-row-title" style={{ display: "block" }}>{p.who}</span><span className="fh-row-sub">{p.gets}</span></span>
                  </span>
                  <span className="fh-crew-own">
                    {p.email && <Mail size={15} />}
                    {p.text && <MessageSquare size={15} />}
                    <span className="fh-card-meta">{p.role}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Closing ── */}
      <section className="fh-cta">
        <div className="fh-wrap">
          <p className="fh-eyebrow">Get started</p>
          <h2>Be at the ramp before the prop stops.</h2>
          <p className="fh-body">Open FinalPing, add a tail number, and let it watch the approach for you.</p>
          <div className="fh-actions">
            <Link href="/app" className="fh-btn primary">
              Open the web app
              <ArrowRight size={16} strokeWidth={2.5} aria-hidden="true" />
            </Link>
            <Link href="/pricing" className="fh-btn ghost">View pricing</Link>
          </div>
          <p className="fh-cta-note">
            Questions or a bug to report? Write to{" "}
            <a href="mailto:aircraftalerts@finalpingapp.com" className="fh-textlink">aircraftalerts@finalpingapp.com</a>
          </p>
        </div>
      </section>
    </div>
  );
}
