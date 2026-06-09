/**
 * GFA VRCC — Slogan Engine
 * Personalized neuro-cognitive training using the 59-slogan "Recovering the Mind" system.
 * Uses typed public.icare_phase enum array for ICARE phase matching.
 */

import { slogans as sloganApi } from "./gfaApiClient.js";

// ICARE phase → human-readable label
export const ICARE_LABELS = {
  identify: "Identify — building trust",
  connect: "Connect — linking to community",
  assess: "Assess — tracking wellness",
  respond: "Respond — taking action",
  empower: "Empower — giving back",
};

// Factor colors matching GRAVRCC_v6 dashboard
export const FACTOR_COLORS = {
  Hope: { bg: "#EEEDFE", text: "#3C3489" },
  Grace: { bg: "#E1F5EE", text: "#085041" },
  Neuroplasticity: { bg: "#E6F1FB", text: "#0C447C" },
  Identity: { bg: "#FAEEDA", text: "#633806" },
  Community: { bg: "#EAF3DE", text: "#27500A" },
  Resilience: { bg: "#FCEBEB", text: "#791F1F" },
  Action: { bg: "#E6F1FB", text: "#1B4F8A" },
};

/**
 * Fetch a slogan matched to the participant's current ICARE phase.
 * Returns a randomly selected slogan from the top 10 by composite score.
 */
export async function getSloganForPhase(icarePhase) {
  return sloganApi.getRandom(icarePhase || "assess");
}

/**
 * Fetch a batch of slogans for a given phase (for browsing / slogan room).
 */
export async function getSlogansForPhase(icarePhase, limit = 10) {
  return sloganApi.getForPhase(icarePhase || "assess", limit);
}

/**
 * Build the factor pills display data from a slogan record.
 * Only includes factors where score is set.
 */
export function buildFactorPills(slogan) {
  const factors = [
    { key: "score_hope", label: "Hope" },
    { key: "score_grace", label: "Grace" },
    { key: "score_neuroplasticity", label: "Neuroplasticity" },
    { key: "score_identity", label: "Identity" },
    { key: "score_community", label: "Community" },
    { key: "score_resilience", label: "Resilience" },
    { key: "score_action", label: "Action" },
  ];

  return factors
    .filter((f) => slogan[f.key] != null)
    .map((f) => ({
      label: f.label,
      score: slogan[f.key],
      colors: FACTOR_COLORS[f.label] || FACTOR_COLORS.Hope,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

/**
 * SloganSession — manages a participant's active slogan session.
 * Tracks shown slogans to avoid repeats within a session.
 */
export class SloganSession {
  constructor(participantId, icarePhase) {
    this.participantId = participantId;
    this.icarePhase = icarePhase || "assess";
    this.shownIds = new Set();
    this.current = null;
    this._pool = [];
  }

  async next() {
    // Refill pool when empty
    if (this._pool.filter((s) => !this.shownIds.has(s.id)).length === 0) {
      const fetched = await sloganApi.getForPhase(this.icarePhase, 20);
      this._pool = Array.isArray(fetched) ? fetched : [];
      // If we've shown everything, reset to allow cycling
      if (this._pool.every((s) => this.shownIds.has(s.id))) {
        this.shownIds.clear();
      }
    }

    const available = this._pool.filter((s) => !this.shownIds.has(s.id));
    if (available.length === 0) return null;

    const slogan = available[Math.floor(Math.random() * available.length)];
    this.shownIds.add(slogan.id);
    this.current = slogan;
    return slogan;
  }

  async saveReflection(reflectionText, resonanceScore) {
    if (!this.current) return null;
    return sloganApi.logJournalEntry(this.participantId, this.current.id, {
      reflection_text: reflectionText,
      resonance_score: resonanceScore,
      icare_phase: this.icarePhase,
    });
  }
}
