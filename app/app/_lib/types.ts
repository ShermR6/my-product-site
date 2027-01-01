// Shapes returned by the tracker backend (aircraft-tracker-backend), as the
// web app uses them. Timestamps are ISO strings in UTC, usually without a zone
// suffix: parse them with parseUtc() from ./format.

export type Me = {
  id: string;
  email: string;
  display_name: string | null;
  /** The organization they work in, and what they are in it. Its owner is the one whose plan counts. */
  org_name?: string;
  org_role?: OrgRole;
  license_tier: string;
  /** "feeder" when the plan is the free one for feeding adsb.lol. */
  plan_source?: string | null;
  expires_at: string | null;
};

export type OrgRole = "owner" | "admin" | "member";

export type OrgMember = {
  id: string;
  name: string;
  email: string;
  role: OrgRole;
  you: boolean;
  email_on: boolean;
  sms_on: boolean;
  joined_at: string | null;
  /** When their time on duty ends. null: off duty. */
  on_duty_until: string | null;
  working?: Working;
};

/** Whether someone is working now: switched on by hand, or inside one of their shifts. */
export type Working = {
  on: boolean;
  why: "manual" | "shift" | null;
  until: string | null;
  /** When off: the start of their next shift in the coming two weeks. */
  next: string | null;
};

/** A shift on one date. A repeating one comes once for each date it is on, with the same id. */
export type OrgShift = {
  id: string;
  member_id: string;
  /** YYYY-MM-DD at the home airport, like the times. An end at or before the start is the next day. */
  date: string;
  start: string;
  end: string;
  /** The weekdays it repeats on, 0 is Monday. Empty: this date only. */
  repeat: number[];
  /** The last date it can fall on. null: it keeps going. */
  until: string | null;
};

export type OrgSchedule = {
  timezone: string;
  today: string;
  can_edit: boolean;
  members: { id: string; name: string; you: boolean }[];
  shifts: OrgShift[];
};

export type OrgActivityKind =
  | "claimed" | "released" | "acked" | "duty_on" | "duty_off" | "joined" | "left" | "removed"
  | "invited" | "role_changed" | "schedule_changed" | "renamed";

export type OrgActivity = {
  id: string;
  at: string;
  kind: OrgActivityKind | string;
  /** null: a shared phone, or nobody in particular. */
  who: string | null;
  you: boolean;
  tail: string | null;
  about: string | null;
};

export type OrgInvite = { id: string; email: string; role: "admin" | "member"; sent_at: string; expires_at: string };

export type Org = {
  name: string;
  role: OrgRole;
  /** How many people the plan covers, the owner included. null: any number. */
  member_limit: number | null;
  /** People's own alerts go only to whoever is on duty. */
  duty_only: boolean;
  /** Somebody gave it a name. */
  named?: boolean;
  /** Anybody has working hours set. */
  has_schedule?: boolean;
  timezone?: string;
  members: OrgMember[];
  /** Empty for plain members, who may not see them. */
  invites: OrgInvite[];
};

/** Someone saying "I have this one" about an aircraft. Ends when released or at expires_at. */
export type OrgClaim = {
  id: string;
  aircraft_id: string;
  tail_number: string;
  by: string;
  yours: boolean;
  claimed_at: string;
  expires_at: string;
};

/** An invite just made. The link is shown once: only the email and this answer have it. */
export type SentInvite = OrgInvite & { link: string; emailed: boolean };

/** What one person gets on their own phone and email. */
export type MyAlerts = {
  email: string;
  email_on: boolean;
  phone: string | null;
  /** false: nothing is texted to it yet. Missing from an older tracker. */
  phone_verified?: boolean;
  sms_on: boolean;
  muted: boolean;
  /** null: every aircraft. */
  aircraft_ids: string[] | null;
  /** Events switched off, e.g. ["10nm", "takeoff"]. */
  off_types: string[];
  /** Which of "email" and "sms" the plan covers. */
  channels: string[];
};

export type Aircraft = {
  id: string;
  tail_number: string;
  icao24: string | null;
  friendly_name: string | null;
  aircraft_type: string | null;
  alert_distances: number[] | null;
  /** The colour picked for it, "#RRGGBB", or null for the default. */
  paint_color?: string | null;
  /** What it broadcasts on, once anything has heard it: 1090 MHz ADS-B, 978 MHz UAT, or no ADS-B out. */
  link?: "1090" | "978" | "not1090" | "none" | null;
  /** Over the plan's aircraft cap (the free feeder plan's 5): listed but not tracked. */
  paused?: boolean;
  active: boolean;
  created_at: string;
};

export type LiveAircraft = {
  tail_number: string;
  icao24: string | null;
  status: string;
  on_ground: boolean | null;
  distance_nm: number;
  altitude_ft_agl: number | null;
  altitude_ft_msl: number | null;
  velocity_kts: number | null;
  heading: number | null;
  is_approaching: boolean;
  /** While flying: "arriving", "departing" or "away". */
  flight_status?: string | null;
  last_seen: string;
  latitude: number | null;
  longitude: number | null;
  source: string | null;
  /** The transponder code last heard, "1200". */
  squawk?: string | null;
  /** "7500", "7600" or "7700" while it squawks one. */
  emergency?: string | null;
};

/** One aircraft's flight so far, as the backend recorded it. */
/** One recorded flight of the last 48 hours, as listed for replay. */
export type RecordedFlight = {
  id: number;
  tail: string;
  icao24: string;
  started_at: string;
  last_at: string;
  in_progress: boolean;
  minutes: number;
  max_alt_ft: number | null;
  /** The altitudes are above sea level throughout. Missing from an older
   *  backend, which gives them as the transponder sent them. */
  alt_corrected?: boolean;
  points: number;
};

/** [unix seconds, lat, lon, altitude ft MSL or null, ground speed kt or null,
 *  track or null, on the ground 0/1, source: a adsb.lol, f FlyItalyADSB,
 *  r receiver, h FlyItalyADSB's track]. Oldest first. */
export type FlightPoint = [number, number, number, number | null, number | null, number | null, number, string];

/** A recorded flight with every point, for replay. */
export type RecordedFlightDetail = Omit<RecordedFlight, "points"> & {
  points: FlightPoint[];
  alerts: { type: string; at: string }[];
  filled_from_history: boolean;
  /** [from, to] unix seconds whose altitudes are as the transponder sent them,
   *  because the air pressure then is not known. Missing from an older backend. */
  uncorrected?: [number, number][];
  /** Elevation of the account's field, when known. */
  field_elevation_ft?: number | null;
};

export type FlightTrail = {
  tail: string;
  /** When this flight's trail began. null when there is none. */
  started_at: string | null;
  /** Oldest first: [latitude, longitude, unix seconds]. */
  points: [number, number, number][];
};

export type Runway = {
  leIdent: string | null;
  leHdg: number | null;
  heIdent: string | null;
  heHdg: number | null;
  lengthFt: number | null;
  leLat?: number | null;
  leLon?: number | null;
  heLat?: number | null;
  heLon?: number | null;
};

export type RunwayCorridor = { runway: string; outline: [number, number][] };

export type AirportConfig = {
  id: string;
  airport_code: string | null;
  airport_name: string | null;
  latitude: string;
  longitude: string;
  elevation_ft_msl: number;
  alert_distances_nm: (string | number)[] | null;
  runway_info: Runway[] | null;
  /** The strips that decide which runway an alert names, as [lon, lat] corners. Missing from an older tracker. */
  runway_corridors?: RunwayCorridor[];
  approach_corridor_enabled: boolean | null;
  approach_runway_heading: number | null;
  approach_runway_headings: number[] | null;
  quiet_hours_enabled: boolean | null;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  /** The zone those two are written in, like "America/Chicago". Missing from an older tracker. */
  quiet_hours_timezone?: string | null;
  /** The zone at the airport. */
  airport_timezone?: string | null;
  /** Quiet hours are holding alerts back right now. */
  quiet_now?: boolean;
  /** Landed / Took off at other airports too, named after them. */
  away_field_alerts?: boolean | null;
  /** The other airports those are sent for, e.g. ["KGLE", "52F"]. */
  away_airports?: string[] | null;
};

export type AirportMatch = {
  icao: string;
  name: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  elev: number;
  iata: string;
  runways: Runway[];
};

export type Integration = {
  id: string;
  type: string;
  config: Record<string, string | undefined>;
  enabled: boolean;
  created_at: string;
  /** Text channels: false until its number is verified, and nothing is sent to it. Missing or null otherwise. */
  verified?: boolean | null;
};

export type NotificationLog = {
  id: string;
  aircraft_tail: string;
  alert_type: string;
  message: string;
  integration_type: string;
  status: string;
  /** The person it went to, for alerts on somebody's own phone or email. null: a shared channel. */
  recipient?: string | null;
  sent_at: string;
  /** Who answered it by texting ACK, and when. The delivery status stays as it was. */
  acked_at?: string | null;
  acked_by?: string | null;
};

export type LogsPage = { logs: NotificationLog[]; total: number; page: number; pages: number };

export type AlertSetting = {
  id: string;
  alert_type: string;
  enabled: boolean;
  message_template: string;
};

export type Routing = Record<string, string[]>;

export type GroundStats = {
  version?: string;
  uptime_s?: number;
  msg_rate?: number;
  aircraft_count?: number;
  /** Whether adsb.lol is getting data from this receiver's own feed. */
  feeding?: boolean;
  /** Whether adsb.lol has this receiver's MLAT client. Receivers from 4.1 on. */
  mlat?: boolean;
  /** How many other receivers the MLAT client is in sync with. */
  mlat_peers?: number;
};

/** Where the account stands on the free plan for feeding adsb.lol. */
export type FeederStatus = {
  /** Days in the window the receiver really fed. */
  days_fed: number;
  /** Days that count towards the rule (fed, or credited to a new feeder). */
  days_counted: number;
  days_needed: number;
  window_days: number;
  minutes_today: number;
  minutes_per_day: number;
  since: string | null;
  qualifies: boolean;
  /** Last day the plan holds if the receiver stopped feeding now. */
  valid_until: string | null;
  plan: "feeder" | "paid" | "none";
  /** The receiver last heard from. linked false: it already earns for another
   *  account. null: it has not said which receiver it is (software before 4.0). */
  device?: { model: string | null; linked: boolean | null; why: "no_feed_client" | "not_connected" | "no_data" | null } | null;
};

export type GroundStatus = {
  online: boolean;
  last_seen: string | null;
  last_seen_seconds: number | null;
  /** Last four characters of the device key. The key itself: /api/ground/key. */
  gs_key_hint: string | null;
  stats: GroundStats | null;
  feeder?: FeederStatus | null;
};

export type GroundRange = {
  range_nm: number[] | null;
  updated_at: string | null;
  receiver_lat: number | null;
  receiver_lon: number | null;
};

export type SavedLocation = {
  id: string;
  name: string;
  airport_code: string | null;
  latitude: string;
  longitude: string;
  elevation_ft_msl: number | null;
  is_active: boolean;
};
