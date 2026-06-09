/**
 * GFA VRCC — Supabase API Client
 * Connects to GRAVRCC_v6 via vrcc-api-gateway and grace-companion edge functions.
 * All writes auto-strip system-managed and GENERATED ALWAYS fields.
 */

const SUPABASE_URL = "https://yqonwnzqtgmnoiymkefk.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlxb253bnpxdGdtbm9peW1rZWZrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NzAyMjYsImV4cCI6MjA5NjQ0NjIyNn0.hLM835tonfdHyPnoaJ16dAMiAqwavR15uzN8NelR9-A";

const GATEWAY_URL = `${SUPABASE_URL}/functions/v1/vrcc-api-gateway`;
const GRACE_URL = `${SUPABASE_URL}/functions/v1/grace-companion`;

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------

function getAuthHeader() {
  const session = _getSession();
  const token = session?.access_token ?? SUPABASE_ANON_KEY;
  return `Bearer ${token}`;
}

let _sessionStore = null;

function _getSession() {
  if (_sessionStore) return _sessionStore;
  try {
    const raw = localStorage.getItem("vrcc_session");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(session) {
  _sessionStore = session;
  try {
    localStorage.setItem("vrcc_session", JSON.stringify(session));
  } catch {}
}

export function clearSession() {
  _sessionStore = null;
  try {
    localStorage.removeItem("vrcc_session");
  } catch {}
}

// ---------------------------------------------------------------------------
// Core gateway call
// ---------------------------------------------------------------------------

async function gateway(action, table, payload = {}) {
  const res = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: getAuthHeader(),
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ action, table, ...payload }),
  });

  const json = await res.json();
  if (!res.ok) throw new GFAError(json.error ?? "Gateway error", res.status, json);
  return json;
}

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

export class GFAError extends Error {
  constructor(message, status, detail) {
    super(message);
    this.name = "GFAError";
    this.status = status;
    this.detail = detail;
  }
}

// ---------------------------------------------------------------------------
// Auth — Supabase Auth endpoints
// ---------------------------------------------------------------------------

export const auth = {
  async signUp(email, password, metadata = {}) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ email, password, data: metadata }),
    });
    const json = await res.json();
    if (json.access_token) setSession(json);
    return json;
  },

  async signIn(email, password) {
    const res = await fetch(
      `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ email, password }),
      }
    );
    const json = await res.json();
    if (json.access_token) setSession(json);
    return json;
  },

  async signOut() {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: "POST",
      headers: {
        Authorization: getAuthHeader(),
        apikey: SUPABASE_ANON_KEY,
      },
    });
    clearSession();
  },

  getSession: _getSession,
};

// ---------------------------------------------------------------------------
// Participants
// ---------------------------------------------------------------------------

export const participants = {
  async getProfile(participantId) {
    const { data } = await gateway("select", "participant_profile", {
      filters: { id: participantId },
      limit: 1,
    });
    return data?.[0] ?? null;
  },

  async getSummary(participantId) {
    const { data } = await gateway("participant-summary", "participant_profile", {
      filters: { participant_id: participantId },
    });
    return data;
  },

  async create(profileData) {
    return gateway("insert", "participant_profile", { data: profileData });
  },

  async update(participantId, updates) {
    return gateway("update", "participant_profile", {
      data: updates,
      filters: { id: participantId },
    });
  },
};

// ---------------------------------------------------------------------------
// Wellness Check-in (My Pulse)
// ---------------------------------------------------------------------------

export const pulse = {
  async checkin(participantId, checkinData) {
    return gateway("insert", "participant_pulse", {
      data: { participant_id: participantId, ...checkinData },
    });
  },

  async getHistory(participantId, limit = 30) {
    return gateway("select", "participant_pulse", {
      filters: { participant_id: participantId },
      columns:
        "checked_in_at,mood_score,wellbeing_composite,isolation_flag,return_to_use_flag,recovery_status,physical_health_score,mental_clarity_score,emotional_stability_score,purpose_meaning_score,financial_stability_score,spiritual_wellbeing_score,exercise_today,grace_prompt_mode",
      limit,
    });
  },

  async getLatest(participantId) {
    const { data } = await pulse.getHistory(participantId, 1);
    return data?.[0] ?? null;
  },
};

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export const goals = {
  async list(participantId) {
    return gateway("select", "participant_goals", {
      filters: { participant_id: participantId, is_active: true },
    });
  },

  async create(participantId, goalData) {
    return gateway("insert", "participant_goals", {
      data: { participant_id: participantId, ...goalData },
    });
  },

  async update(goalId, updates) {
    return gateway("update", "participant_goals", {
      data: updates,
      filters: { id: goalId },
    });
  },

  async complete(goalId) {
    return gateway("update", "participant_goals", {
      data: { status: "completed", completed_date: new Date().toISOString().split("T")[0] },
      filters: { id: goalId },
    });
  },

  async remove(goalId) {
    return gateway("soft-delete", "participant_goals", { filters: { id: goalId } });
  },
};

// ---------------------------------------------------------------------------
// Coaching Sessions
// ---------------------------------------------------------------------------

export const sessions = {
  async list(participantId, limit = 20) {
    return gateway("select", "coaching_sessions", {
      filters: { participant_id: participantId },
      limit,
    });
  },

  async create(sessionData) {
    return gateway("insert", "coaching_sessions", { data: sessionData });
  },

  async update(sessionId, updates) {
    return gateway("update", "coaching_sessions", {
      data: updates,
      filters: { id: sessionId },
    });
  },
};

// ---------------------------------------------------------------------------
// Recovery Capital (BARC-10)
// ---------------------------------------------------------------------------

export const recoveryCapital = {
  async getLatest(participantId) {
    const { data } = await gateway("select", "recovery_capital", {
      filters: { participant_id: participantId },
      columns:
        "id,assessed_at,barc10_total_score,meets_remission_threshold,domain_housing_pct,domain_employment_pct,domain_social_pct,domain_physical_pct,domain_mental_pct,domain_spiritual_pct,domain_legal_pct,domain_recovery_pct,icare_phase",
      limit: 1,
    });
    return data?.[0] ?? null;
  },

  async submit(participantId, assessmentData) {
    const result = await gateway("insert", "recovery_capital", {
      data: { participant_id: participantId, ...assessmentData },
    });
    // Dual-write: update participant_profile.last_barc10_score
    if (result.data?.barc10_total_score) {
      await participants.update(participantId, {
        last_barc10_score: result.data.barc10_total_score,
        last_barc10_date: new Date().toISOString().split("T")[0],
      });
    }
    return result;
  },
};

// ---------------------------------------------------------------------------
// Slogans
// ---------------------------------------------------------------------------

export const slogans = {
  async getForPhase(icarePhase, limit = 10) {
    // Use Supabase REST directly for array contains filter
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/recovery_slogans?select=id,slogan_text,category,composite_score,icare_phases&is_active=eq.true&icare_phases=cs.%7B${icarePhase}%7D&order=composite_score.desc&limit=${limit}`,
      {
        headers: {
          Authorization: getAuthHeader(),
          apikey: SUPABASE_ANON_KEY,
          "Accept-Profile": "content",
        },
      }
    );
    return res.json();
  },

  async getRandom(icarePhase) {
    const slogans = await this.getForPhase(icarePhase, 10);
    if (!slogans?.length) return null;
    return slogans[Math.floor(Math.random() * slogans.length)];
  },

  async logJournalEntry(participantId, sloganId, reflection) {
    return gateway("insert", "slogan_journal_entry", {
      data: { participant_id: participantId, slogan_id: sloganId, ...reflection },
    });
  },
};

// ---------------------------------------------------------------------------
// Resources — Iowa Provider Finder
// ---------------------------------------------------------------------------

export const providers = {
  async findNearby(lat, lng, radiusMiles = 50, filters = {}) {
    // Haversine distance query via REST (no PostGIS required)
    const params = new URLSearchParams({
      select:
        "id,organization_name,provider_type,description,city,county,judicial_district,phone_primary,phone_crisis,website_url,virtual_available,medicaid_accepted,peer_led,trauma_informed,justice_involved,lat,lng",
      is_active: "eq.true",
      ...Object.fromEntries(
        Object.entries(filters)
          .filter(([, v]) => v !== undefined && v !== null)
          .map(([k, v]) => [k, `eq.${v}`])
      ),
    });

    const res = await fetch(`${SUPABASE_URL}/rest/v1/iowa_providers?${params}`, {
      headers: {
        Authorization: getAuthHeader(),
        apikey: SUPABASE_ANON_KEY,
        "Accept-Profile": "resources",
      },
    });

    const data = await res.json();
    if (!Array.isArray(data)) return data;

    // Client-side Haversine sort (database has lat/lng indexed)
    return data
      .map((p) => ({
        ...p,
        distance_miles:
          p.lat && p.lng
            ? haversineMiles(lat, lng, p.lat, p.lng)
            : null,
      }))
      .sort((a, b) => (a.distance_miles ?? 999) - (b.distance_miles ?? 999))
      .filter((p) => !p.distance_miles || p.distance_miles <= radiusMiles);
  },

  async findByCounty(county, filters = {}) {
    return gateway("select", "iowa_providers", {
      filters: { county, is_active: true, ...filters },
      columns:
        "id,organization_name,provider_type,description,city,phone_primary,website_url,virtual_available,medicaid_accepted,peer_led,justice_involved",
    });
  },

  async findByDistrict(district, filters = {}) {
    return gateway("select", "iowa_providers", {
      filters: { judicial_district: district, is_active: true, ...filters },
    });
  },

  async findVirtual() {
    return gateway("select", "iowa_providers", {
      filters: { virtual_available: true, is_active: true },
    });
  },
};

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export const notifications = {
  async list(limit = 20) {
    return gateway("select", "notifications", {
      filters: { is_active: true },
      columns:
        "id,created_at,notification_type,priority,title,body,read_at,dismissed_at,action_url,action_label",
      limit,
    });
  },

  async markRead(notificationId) {
    return gateway("update", "notifications", {
      data: { read_at: new Date().toISOString() },
      filters: { id: notificationId },
    });
  },

  async dismiss(notificationId) {
    return gateway("update", "notifications", {
      data: { dismissed_at: new Date().toISOString() },
      filters: { id: notificationId },
    });
  },
};

// ---------------------------------------------------------------------------
// Grace Companion
// ---------------------------------------------------------------------------

export const grace = {
  /**
   * Send a message to Grace Companion.
   * @param {object} opts
   * @param {string} opts.mode - "daily-check-in" | "slogan-engine" | "goal-support" | "crisis-bridge" | "recovery-reflection"
   * @param {string} opts.participantId
   * @param {string} [opts.message] - User's message
   * @param {Array}  [opts.messages] - Full conversation history for multi-turn
   * @param {string} [opts.sessionId] - UUID for session tracking
   */
  async send({ mode, participantId, message, messages, sessionId }) {
    const res = await fetch(GRACE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: getAuthHeader(),
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        mode,
        participant_id: participantId,
        message,
        messages,
        session_id: sessionId,
      }),
    });

    const json = await res.json();
    if (!res.ok) throw new GFAError(json.error ?? "Grace unavailable", res.status, json);
    return json;
  },

  /** Open a daily check-in conversation */
  async dailyCheckIn(participantId, message) {
    return grace.send({ mode: "daily-check-in", participantId, message });
  },

  /** Get a slogan reflection for current ICARE phase */
  async sloganReflection(participantId, message) {
    return grace.send({ mode: "slogan-engine", participantId, message });
  },

  /** Goal support conversation */
  async goalSupport(participantId, message) {
    return grace.send({ mode: "goal-support", participantId, message });
  },

  /** Crisis bridge — activates when distress is detected */
  async crisisBridge(participantId, message) {
    return grace.send({ mode: "crisis-bridge", participantId, message });
  },

  /** Recovery reflection */
  async recoveryReflection(participantId, message) {
    return grace.send({ mode: "recovery-reflection", participantId, message });
  },
};

// ---------------------------------------------------------------------------
// RTU Events (Return To Use — person-first, JUST GRACE 2026 model)
// ---------------------------------------------------------------------------

export const rtuEvents = {
  async log(participantId, eventData) {
    return gateway("insert", "rtu_events", {
      data: { participant_id: participantId, ...eventData },
    });
  },

  async getHistory(participantId) {
    return gateway("select", "rtu_events", {
      filters: { participant_id: participantId },
      columns:
        "id,event_date,substance_involved,event_type,contributing_factors,protective_factors_present,self_reported,crisis_activated,coach_response_notes,resilience_narrative,icare_phase",
    });
  },
};

// ---------------------------------------------------------------------------
// Utility: Haversine distance (miles)
// ---------------------------------------------------------------------------

function haversineMiles(lat1, lng1, lat2, lng2) {
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

// ---------------------------------------------------------------------------
// Default export — convenience bundle
// ---------------------------------------------------------------------------

const gfaClient = {
  auth,
  participants,
  pulse,
  goals,
  sessions,
  recoveryCapital,
  slogans,
  providers,
  notifications,
  grace,
  rtuEvents,
  setSession,
  clearSession,
};

export default gfaClient;
