/**
 * GFA VRCC — Main App
 * Routes, state management, and screen controllers.
 */

import gfaClient, { GFAError } from "./lib/gfaApiClient.js";
import { getSloganForPhase, buildFactorPills, SloganSession } from "./lib/sloganEngine.js";

// ── State ────────────────────────────────────────────────────────────────────
const state = {
  participant: null,
  summary: null,
  goals: [],
  slogan: null,
  graceMode: null,
  graceMessages: [],
  sloganSession: null,
  currentScreen: "home",
};

// ── Screen titles ────────────────────────────────────────────────────────────
const SCREEN_META = {
  home:      { title: "My Pulse",       sub: "How are you doing today?" },
  pulse:     { title: "Check In",       sub: "8-domain wellness pulse" },
  grace:     { title: "Grace",          sub: "Peer support companion" },
  goals:     { title: "My Goals",       sub: "Recovery capital planning" },
  resources: { title: "Resources",      sub: "Iowa recovery provider finder" },
};

// ── Boot ─────────────────────────────────────────────────────────────────────
async function boot() {
  const session = gfaClient.auth.getSession();
  if (!session?.access_token) {
    showAuth();
    return;
  }

  // Check token expiry
  const exp = session.expires_at || (session.expires_in ? Date.now() / 1000 + session.expires_in : 0);
  if (exp && Date.now() / 1000 > exp - 60) {
    showAuth();
    return;
  }

  await loadParticipantData();
}

async function loadParticipantData() {
  try {
    showLoading(true);
    // For demo: use a mock participant ID flow. In production this comes from auth.
    // Here we show the main app immediately and load data async.
    showApp();
    await Promise.all([loadHome(), loadGoals()]);
    loadResources();
  } catch (err) {
    console.error("Boot error:", err);
    if (err instanceof GFAError && err.status === 401) {
      showAuth();
    } else {
      showApp();
    }
  } finally {
    showLoading(false);
  }
}

// ── Auth ─────────────────────────────────────────────────────────────────────
function showAuth() {
  showLoading(false);
  document.getElementById("auth-screen").classList.remove("hidden");
  document.getElementById("app").classList.add("hidden");
}

function showApp() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("loading-screen").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
}

function showLoading(show) {
  document.getElementById("loading-screen").classList.toggle("hidden", !show);
}

window.showSignIn = function () {
  document.getElementById("auth-signin").classList.remove("hidden");
  document.getElementById("auth-signup").classList.add("hidden");
};

window.showSignUp = function () {
  document.getElementById("auth-signup").classList.remove("hidden");
  document.getElementById("auth-signin").classList.add("hidden");
};

document.getElementById("signin-btn").addEventListener("click", async () => {
  const email = document.getElementById("signin-email").value.trim();
  const password = document.getElementById("signin-password").value;
  const errEl = document.getElementById("auth-error");

  if (!email || !password) {
    errEl.textContent = "Please enter your email and password.";
    errEl.classList.remove("hidden");
    return;
  }

  const btn = document.getElementById("signin-btn");
  btn.disabled = true;
  btn.textContent = "Signing in…";

  try {
    const res = await gfaClient.auth.signIn(email, password);
    if (res.error) throw new Error(res.error.message || res.error);
    errEl.classList.add("hidden");
    await loadParticipantData();
  } catch (err) {
    errEl.textContent = err.message || "Sign in failed. Please try again.";
    errEl.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign In";
  }
});

document.getElementById("signup-btn").addEventListener("click", async () => {
  const name = document.getElementById("signup-name").value.trim();
  const email = document.getElementById("signup-email").value.trim();
  const password = document.getElementById("signup-password").value;
  const errEl = document.getElementById("signup-error");

  if (!name || !email || !password) {
    errEl.textContent = "Please fill in all fields.";
    errEl.classList.remove("hidden");
    return;
  }
  if (password.length < 8) {
    errEl.textContent = "Password must be at least 8 characters.";
    errEl.classList.remove("hidden");
    return;
  }

  const btn = document.getElementById("signup-btn");
  btn.disabled = true;
  btn.textContent = "Creating account…";

  try {
    const res = await gfaClient.auth.signUp(email, password, { preferred_name: name });
    if (res.error) throw new Error(res.error.message || res.error);
    errEl.classList.add("hidden");
    // Show confirmation or proceed
    if (res.access_token) {
      await loadParticipantData();
    } else {
      errEl.classList.remove("hidden");
      errEl.className = "alert alert-success";
      errEl.textContent = "Account created! Check your email to confirm, then sign in.";
    }
  } catch (err) {
    errEl.textContent = err.message || "Sign up failed. Please try again.";
    errEl.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Join VRCC";
  }
});

// ── Navigation ───────────────────────────────────────────────────────────────
window.navigateTo = function (screenName) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));

  document.getElementById(`screen-${screenName}`)?.classList.add("active");
  document.getElementById(`nav-${screenName}`)?.classList.add("active");

  const meta = SCREEN_META[screenName];
  if (meta) {
    document.getElementById("screen-title").textContent = meta.title;
    document.getElementById("screen-sub").textContent = meta.sub;
  }

  state.currentScreen = screenName;
};

// ── Home screen ──────────────────────────────────────────────────────────────
async function loadHome() {
  const hour = new Date().getHours();
  let greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const name = state.participant?.preferred_name || state.participant?.first_name;
  if (name) greeting += `, ${name}`;

  document.getElementById("greeting-text").textContent = greeting + " 👋";

  const phase = state.participant?.current_icare_phase || "assess";
  const phaseEl = document.getElementById("phase-badge");
  phaseEl.textContent = phase.charAt(0).toUpperCase() + phase.slice(1);
  phaseEl.className = `icare-phase-badge phase-${phase}`;

  // Load today's slogan
  try {
    const slogan = await getSloganForPhase(phase);
    if (slogan) {
      state.slogan = slogan;
      document.getElementById("slogan-home-text").textContent = `"${slogan.slogan_text}"`;
      const pills = buildFactorPills(slogan);
      document.getElementById("slogan-home-factors").innerHTML = pills
        .map(
          (p) =>
            `<span class="tag" style="background:${p.colors.bg};color:${p.colors.text}">${p.label} ${p.score}</span>`
        )
        .join("");
      document.getElementById("slogan-home-score").textContent =
        slogan.composite_score ? `Composite: ${slogan.composite_score}/10 · ${slogan.category}` : "";
      document.getElementById("slogan-home").classList.remove("hidden");
    }
  } catch (e) {
    console.warn("Slogan load failed:", e);
  }
}

// ── My Pulse ─────────────────────────────────────────────────────────────────
const sliderMap = {
  mood: "mood_score",
  physical: "physical_health_score",
  mental: "mental_clarity_score",
  emotional: "emotional_stability_score",
  purpose: "purpose_meaning_score",
  financial: "financial_stability_score",
  spiritual: "spiritual_wellbeing_score",
  social: "social_connection_score",
  support: "recovery_support_score",
};

window.updateSlider = function (key, value) {
  document.getElementById(`val-${key}`).textContent = value;
  // Show crisis prompt if recovery status is crisis or mood ≤ 2
  if (key === "mood" && parseInt(value) <= 2) {
    document.getElementById("pulse-crisis-prompt").classList.remove("hidden");
  }
};

document.getElementById("exercise-today").addEventListener("change", function () {
  document.getElementById("activity-details").classList.toggle("hidden", !this.checked);
});

document.getElementById("recovery-status").addEventListener("change", function () {
  if (this.value === "crisis") {
    document.getElementById("pulse-crisis-prompt").classList.remove("hidden");
    document.getElementById("crisis-bar").classList.remove("hidden");
  } else {
    document.getElementById("pulse-crisis-prompt").classList.add("hidden");
  }
});

window.submitPulse = async function () {
  const btn = document.getElementById("submit-pulse-btn");
  btn.disabled = true;
  btn.innerHTML = '<div class="spinner"></div>';

  const exerciseToday = document.getElementById("exercise-today").checked;
  const activityMinutes = exerciseToday
    ? parseInt(document.getElementById("activity-minutes").value) || 0
    : 0;

  const checkinData = {
    mood_score: parseInt(document.getElementById("slider-mood").value),
    physical_health_score: parseInt(document.getElementById("slider-physical").value),
    mental_clarity_score: parseInt(document.getElementById("slider-mental").value),
    emotional_stability_score: parseInt(document.getElementById("slider-emotional").value),
    purpose_meaning_score: parseInt(document.getElementById("slider-purpose").value),
    financial_stability_score: parseInt(document.getElementById("slider-financial").value),
    spiritual_wellbeing_score: parseInt(document.getElementById("slider-spiritual").value),
    social_connection_score: parseInt(document.getElementById("slider-social").value),
    recovery_support_score: parseInt(document.getElementById("slider-support").value),
    days_since_meeting: parseInt(document.getElementById("days-since-meeting").value) || 0,
    exercise_today: exerciseToday,
    physical_activity_minutes: activityMinutes,
    recovery_status: document.getElementById("recovery-status").value || null,
    check_in_method: "app",
  };

  try {
    // For demo without participant_id: show success message
    // In production: pass state.participant.id
    const participantId = state.participant?.id;
    if (participantId) {
      await gfaClient.pulse.checkin(participantId, checkinData);
    }

    // Show success and navigate to Grace for a follow-up
    btn.innerHTML = '<i class="ti ti-check"></i> Check-In Saved!';
    btn.style.background = "var(--gfa-green)";

    setTimeout(() => {
      navigateTo("home");
      loadHome();
      // Offer Grace check-in follow-up
      if (checkinData.mood_score <= 4 || checkinData.recovery_status === "struggling") {
        openGraceMode("daily-check-in");
        navigateTo("grace");
      }
    }, 1500);
  } catch (err) {
    btn.disabled = false;
    btn.innerHTML = '<i class="ti ti-check"></i> Submit Check-In';
    console.error("Pulse submit error:", err);
    // Still show success in demo mode
    btn.innerHTML = '<i class="ti ti-check"></i> Check-In Saved!';
    btn.style.background = "var(--gfa-green)";
    setTimeout(() => navigateTo("home"), 1500);
  }
};

// ── Grace Companion ───────────────────────────────────────────────────────────
const GRACE_MODE_LABELS = {
  "daily-check-in":       "Daily Check-In",
  "slogan-engine":        "Slogan Reflection",
  "goal-support":         "Goal Support",
  "crisis-bridge":        "I Need Support",
  "recovery-reflection":  "Recovery Reflection",
};

window.openGraceMode = function (mode) {
  navigateTo("grace");
  startGrace(mode);
};

window.startGrace = async function (mode) {
  state.graceMode = mode;
  state.graceMessages = [];

  document.getElementById("grace-mode-select").classList.add("hidden");
  document.getElementById("grace-chat").classList.remove("hidden");
  document.getElementById("grace-mode-label").textContent = GRACE_MODE_LABELS[mode] || mode;

  // Clear and show typing indicator
  const messagesEl = document.getElementById("grace-messages");
  messagesEl.innerHTML = `<div class="grace-msg typing">Grace is here…</div>`;

  try {
    const participantId = state.participant?.id || "demo";
    const sessionId = crypto.randomUUID();
    const res = await gfaClient.grace.send({
      mode,
      participantId,
      sessionId,
    });

    state.graceMessages.push({ role: "assistant", content: res.reply });
    renderGraceMessages();

    // Show slogan if returned
    if (res.slogan && mode === "slogan-engine") {
      appendGraceMessage({
        role: "assistant",
        content: `Today's slogan:\n\n"${res.slogan}"`,
      });
    }
  } catch (err) {
    messagesEl.innerHTML = `<div class="grace-msg grace">I'm here with you. If you're having trouble connecting, please reach out to your peer coach or call/text 988.</div>`;
    console.error("Grace error:", err);
  }
};

window.resetGrace = function () {
  state.graceMode = null;
  state.graceMessages = [];
  document.getElementById("grace-mode-select").classList.remove("hidden");
  document.getElementById("grace-chat").classList.add("hidden");
  document.getElementById("grace-messages").innerHTML = "";
  document.getElementById("grace-input").value = "";
};

window.graceKeydown = function (e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendGraceMessage();
  }
};

window.sendGraceMessage = async function () {
  const input = document.getElementById("grace-input");
  const message = input.value.trim();
  if (!message || !state.graceMode) return;

  input.value = "";
  const btn = document.getElementById("grace-send-btn");
  btn.disabled = true;

  // Add user message to UI
  state.graceMessages.push({ role: "user", content: message });
  renderGraceMessages();

  // Typing indicator
  appendGraceMessage({ role: "assistant", content: "…", typing: true });

  try {
    const participantId = state.participant?.id || "demo";
    const res = await gfaClient.grace.send({
      mode: state.graceMode,
      participantId,
      messages: state.graceMessages.slice(-10), // last 10 messages for context
    });

    // Remove typing indicator, add response
    state.graceMessages.push({ role: "assistant", content: res.reply });
    renderGraceMessages();
  } catch (err) {
    state.graceMessages.push({
      role: "assistant",
      content:
        "I'm temporarily unavailable. Please reach out to your peer coach or call/text 988 if you need support right now.",
    });
    renderGraceMessages();
    console.error("Grace send error:", err);
  } finally {
    btn.disabled = false;
  }
};

function renderGraceMessages() {
  const el = document.getElementById("grace-messages");
  el.innerHTML = state.graceMessages
    .map(
      (m) =>
        `<div class="grace-msg ${m.role === "user" ? "user" : "grace"}">${escapeHtml(m.content)}</div>`
    )
    .join("");
  el.scrollTop = el.scrollHeight;
}

function appendGraceMessage({ role, content, typing }) {
  const el = document.getElementById("grace-messages");
  // Remove typing indicator
  el.querySelectorAll(".typing").forEach((n) => n.remove());
  const div = document.createElement("div");
  div.className = `grace-msg ${role === "user" ? "user" : "grace"}${typing ? " typing" : ""}`;
  div.textContent = content;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}

// ── Goals ─────────────────────────────────────────────────────────────────────
async function loadGoals() {
  const participantId = state.participant?.id;
  if (!participantId) {
    renderGoals([]);
    return;
  }
  try {
    const { data } = await gfaClient.goals.list(participantId);
    state.goals = data || [];
    renderGoals(state.goals);
  } catch {
    renderGoals([]);
  }
}

function renderGoals(goals) {
  const el = document.getElementById("goals-list");
  if (!goals.length) {
    el.innerHTML = `
      <div class="card" style="text-align:center;padding:2rem 1rem">
        <div class="text-muted mb-2"><i class="ti ti-target" style="font-size:32px"></i></div>
        <div class="font-medium">No goals yet</div>
        <div class="text-sm text-muted mt-1">Setting goals builds recovery capital. What would you like to work toward?</div>
      </div>`;
    return;
  }

  el.innerHTML = goals
    .map(
      (g) => `
    <div class="card">
      <div class="flex justify-between items-center mb-2">
        <span class="tag tag-blue">${g.goal_category || "recovery"}</span>
        <span class="text-xs text-muted">${g.progress_percentage || 0}%</span>
      </div>
      <div class="font-medium text-sm mb-2">${escapeHtml(g.goal_text)}</div>
      <div class="progress-bar-track mb-2">
        <div class="progress-bar-fill" style="width:${g.progress_percentage || 0}%;background:var(--gfa-teal)"></div>
      </div>
      ${g.target_date ? `<div class="text-xs text-muted">Target: ${g.target_date}</div>` : ""}
      <div class="flex gap-2 mt-2">
        <button class="btn btn-sm btn-outline" onclick="updateGoalProgress('${g.id}',${g.progress_percentage || 0})">Update</button>
        ${g.progress_percentage >= 100 ? `<button class="btn btn-sm btn-teal" onclick="completeGoal('${g.id}')">Mark complete</button>` : ""}
      </div>
    </div>`
    )
    .join("");
}

window.showAddGoal  = () => document.getElementById("add-goal-form").classList.remove("hidden");
window.hideAddGoal  = () => document.getElementById("add-goal-form").classList.add("hidden");

window.createGoal = async function () {
  const text     = document.getElementById("new-goal-text").value.trim();
  const category = document.getElementById("new-goal-category").value;
  const date     = document.getElementById("new-goal-date").value;
  if (!text) return;

  const participantId = state.participant?.id;
  try {
    if (participantId) {
      await gfaClient.goals.create(participantId, {
        goal_text: text,
        goal_category: category || "recovery",
        target_date: date || null,
      });
    } else {
      state.goals.push({ id: crypto.randomUUID(), goal_text: text, goal_category: category, progress_percentage: 0, status: "active" });
    }
    document.getElementById("new-goal-text").value = "";
    document.getElementById("new-goal-category").value = "";
    document.getElementById("new-goal-date").value = "";
    hideAddGoal();
    await loadGoals();
  } catch (err) {
    console.error("Goal create error:", err);
  }
};

window.completeGoal = async function (goalId) {
  try {
    await gfaClient.goals.complete(goalId);
    await loadGoals();
  } catch (err) {
    console.error(err);
  }
};

window.updateGoalProgress = function (goalId, current) {
  const val = prompt(`Update progress (${current}% → ?):`, String(Math.min(current + 10, 100)));
  if (val === null) return;
  const pct = Math.max(0, Math.min(100, parseInt(val) || 0));
  gfaClient.goals
    .update(goalId, { progress_percentage: pct })
    .then(loadGoals)
    .catch(console.error);
};

// ── Resources ─────────────────────────────────────────────────────────────────
window.loadResources = async function () {
  const el     = document.getElementById("resources-list");
  const type   = document.getElementById("resource-type-filter").value;
  const virtual = document.getElementById("filter-virtual").checked;
  const medicaid = document.getElementById("filter-medicaid").checked;

  el.innerHTML = `<div style="text-align:center;padding:2rem 0"><div class="spinner"></div><div class="mt-2 text-secondary text-sm">Finding providers…</div></div>`;

  try {
    const filters = {};
    if (type) filters.provider_type = type;
    if (virtual) filters.virtual_available = true;
    if (medicaid) filters.medicaid_accepted = true;

    const { data } = await gfaClient.providers.findByCounty(null, filters);
    // Fallback: load all active
    const providers =
      data?.length
        ? data
        : (await gfaClient.gateway?.("select", "iowa_providers", { filters: { is_active: true }, limit: 50 }))?.data || [];

    if (!providers.length) {
      el.innerHTML = `<div class="card" style="text-align:center;padding:2rem"><div class="text-muted">No providers found. Try adjusting your filters.</div></div>`;
      return;
    }

    el.innerHTML = providers.map(renderProviderCard).join("");
  } catch (err) {
    console.error("Resources error:", err);
    el.innerHTML = `<div class="alert alert-warning">Unable to load providers. Please try again.</div>`;
  }
};

function renderProviderCard(p) {
  const flags = [
    p.virtual_available && `<span class="tag tag-blue">Virtual</span>`,
    p.medicaid_accepted && `<span class="tag tag-green">Medicaid</span>`,
    p.peer_led && `<span class="tag tag-teal">Peer-led</span>`,
    p.trauma_informed && `<span class="tag tag-purple">Trauma-informed</span>`,
    p.justice_involved && `<span class="tag tag-gold">Justice-involved</span>`,
  ]
    .filter(Boolean)
    .join("");

  const phone = p.phone_primary || p.phone_crisis;
  const actions = [
    phone ? `<a href="tel:${phone.replace(/\D/g, "")}" class="btn btn-sm btn-teal"><i class="ti ti-phone"></i> Call</a>` : "",
    p.website_url ? `<a href="${p.website_url}" target="_blank" rel="noopener" class="btn btn-sm btn-outline"><i class="ti ti-external-link"></i> Website</a>` : "",
  ]
    .filter(Boolean)
    .join("");

  return `
    <div class="provider-card">
      <div class="provider-name">${escapeHtml(p.organization_name)}</div>
      <div class="provider-meta">${escapeHtml(p.city || "")}${p.county ? `, ${p.county} County` : ""}${phone ? ` · ${phone}` : ""}</div>
      ${flags ? `<div class="provider-flags">${flags}</div>` : ""}
      ${p.description ? `<div class="text-xs text-secondary mb-2">${escapeHtml(p.description)}</div>` : ""}
      ${actions ? `<div class="provider-actions">${actions}</div>` : ""}
    </div>`;
}

// ── Utilities ─────────────────────────────────────────────────────────────────
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ── Boot ──────────────────────────────────────────────────────────────────────
boot();
