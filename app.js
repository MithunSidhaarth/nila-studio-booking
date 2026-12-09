/* ============================================================================
   Nila Studio — booking flow (stage 1)
   A five-step flow driven by a small state machine. Availability, conflict
   checks, references and .ics export all run here against localStorage; this
   is the reference logic the server will enforce for real in stage 2.
   ========================================================================== */

/* ---------- studio facts ---------- */
const OPEN_HOUR = 9;            // first start time (09:00)
const CLOSE_HOUR = 21;          // studio closes 21:00, so the last start is 20:00
const RATE_PER_HOUR = 1200;     // ₹
const HALF_DAY_HOURS = 4;
const HALF_DAY_RATE = 4200;     // ₹
const DAYS_SHOWN = 14;
const NOTICE_MS = 60 * 60 * 1000;   // an hour's notice on same-day slots
const STUDIO_TZ = "Asia/Kolkata";
const STORE_KEY = "nilastudio.bookings.v2";
const SEED_KEY = "nilastudio.seeded.v2";
const THEME_KEY = "nilastudio.theme";

const STEP_TITLES = {
  1: "Pick a date",
  2: "Pick a start time",
  3: "How long do you need?",
  4: "Your details",
  5: "Review and confirm",
};

const $ = (id) => document.getElementById(id);

const state = {
  step: 1,
  maxReached: 1,
  date: null,       // "YYYY-MM-DD"
  start: null,      // hour (number)
  hours: null,      // number
  details: { name: "", phone: "", email: "", purpose: "" },
  lastBooking: null,
};

/* ---------- storage ---------- */
function loadBookings() {
  try { const raw = localStorage.getItem(STORE_KEY); return raw ? JSON.parse(raw) : []; }
  catch { return []; }
}
function saveBookings(list) { localStorage.setItem(STORE_KEY, JSON.stringify(list)); }
function confirmedBookings() { return loadBookings().filter((b) => b.status === "confirmed"); }

/* A few bookings already in the diary, so availability and conflicts have
   something real to work against on a first visit. */
function seedOnce() {
  if (localStorage.getItem(SEED_KEY)) return;
  const seeds = [
    { dayOffset: 1, start: 10, hours: 2, name: "R. Menon", purpose: "Portfolio shoot" },
    { dayOffset: 2, start: 15, hours: 3, name: "K. Iyer", purpose: "Product stills" },
    { dayOffset: 3, start: 9,  hours: 4, name: "Lumen Collective", purpose: "Lookbook" },
    { dayOffset: 5, start: 13, hours: 1, name: "Studio class", purpose: "Lighting workshop" },
  ];
  const seeded = seeds.map((s) => ({
    ref: makeRef(),
    date: isoDate(addDays(new Date(), s.dayOffset)),
    start: s.start, hours: s.hours,
    name: s.name, phone: "", email: "", purpose: s.purpose,
    total: priceFor(s.hours),
    createdAt: new Date().toISOString(),
    status: "confirmed", mine: false,
  }));
  saveBookings([...loadBookings(), ...seeded]);
  localStorage.setItem(SEED_KEY, "1");
}

/* ---------- dates & formatting ---------- */
function addDays(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + n); return d;
}
function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseISO(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); }
function longDate(iso) {
  const d = parseISO(iso);
  const today = isoDate(new Date());
  const tomorrow = isoDate(addDays(new Date(), 1));
  const base = d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  if (iso === today) return `Today, ${base}`;
  if (iso === tomorrow) return `Tomorrow, ${base}`;
  return base;
}
/* compact form for the narrow summary panel, e.g. "Today · 9 Dec" */
function compactDate(iso) {
  const d = parseISO(iso);
  const dd = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  if (iso === isoDate(new Date())) return `Today · ${dd}`;
  if (iso === isoDate(addDays(new Date(), 1))) return `Tomorrow · ${dd}`;
  return `${d.toLocaleDateString("en-IN", { weekday: "short" })} · ${dd}`;
}
function hourLabel(h) { return `${String(h).padStart(2, "0")}:00`; }
function money(n) { return "₹" + n.toLocaleString("en-IN"); }
function priceFor(hours) { return hours >= HALF_DAY_HOURS ? HALF_DAY_RATE : hours * RATE_PER_HOUR; }
function plural(n, word) { return `${n} ${word}${n === 1 ? "" : "s"}`; }
function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- availability ---------- */
function overlaps(booking, hour) { return hour >= booking.start && hour < booking.start + booking.hours; }
function isHourBooked(dateISO, hour, ignoreRef) {
  return confirmedBookings().some((b) => b.date === dateISO && b.ref !== ignoreRef && overlaps(b, hour));
}
function isHourPast(dateISO, hour) {
  const slot = parseISO(dateISO); slot.setHours(hour, 0, 0, 0);
  return slot.getTime() - Date.now() < NOTICE_MS;
}
function slotState(dateISO, hour) {
  if (isHourBooked(dateISO, hour)) return "booked";
  if (isHourPast(dateISO, hour)) return "past";
  return "free";
}
function openHours() { return Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, k) => OPEN_HOUR + k); }
function freeSlotCount(dateISO) { return openHours().filter((h) => slotState(dateISO, h) === "free").length; }
/* Contiguous free hours from a start — this is what caps the duration choices. */
function freeHoursFrom(dateISO, start) {
  let free = 0;
  for (let h = start; h < CLOSE_HOUR; h++) {
    if (slotState(dateISO, h) !== "free") break;
    free++;
  }
  return free;
}

/* ---------- reference ---------- */
function makeRef() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1
  const bytes = new Uint8Array(5); crypto.getRandomValues(bytes);
  let out = ""; bytes.forEach((b) => { out += alphabet[b % alphabet.length]; });
  return "NS-" + out;
}

/* ---------- live-region announcements ---------- */
function announce(msg, assertive = false) {
  const el = assertive ? $("live-assertive") : $("live");
  el.textContent = ""; // reset so repeats are read
  requestAnimationFrame(() => { el.textContent = msg; });
}

/* ---------- a roving-tabindex radiogroup (full keyboard support) ---------- */
function wireRadioGroup(container, onSelect) {
  const radios = () => [...container.querySelectorAll('[role="radio"]')];
  const enabled = () => radios().filter((r) => r.getAttribute("aria-disabled") !== "true");

  function focusTo(el) {
    radios().forEach((r) => r.setAttribute("tabindex", r === el ? "0" : "-1"));
    el.focus();
  }
  // ensure exactly one tabbable
  const checked = radios().find((r) => r.getAttribute("aria-checked") === "true");
  const firstTabbable = checked || enabled()[0] || radios()[0];
  radios().forEach((r) => r.setAttribute("tabindex", r === firstTabbable ? "0" : "-1"));

  container.addEventListener("keydown", (e) => {
    const list = enabled(); if (!list.length) return;
    const current = document.activeElement;
    let idx = list.indexOf(current);
    if (["ArrowRight", "ArrowDown"].includes(e.key)) { e.preventDefault(); idx = idx < 0 ? 0 : (idx + 1) % list.length; focusTo(list[idx]); }
    else if (["ArrowLeft", "ArrowUp"].includes(e.key)) { e.preventDefault(); idx = idx <= 0 ? list.length - 1 : idx - 1; focusTo(list[idx]); }
    else if (e.key === "Home") { e.preventDefault(); focusTo(list[0]); }
    else if (e.key === "End") { e.preventDefault(); focusTo(list[list.length - 1]); }
    else if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (current?.getAttribute("role") === "radio") onSelect(current.dataset.value, current); }
  });

  container.addEventListener("click", (e) => {
    const radio = e.target.closest('[role="radio"]');
    if (radio && radio.getAttribute("aria-disabled") !== "true") { focusTo(radio); onSelect(radio.dataset.value, radio); }
  });
}

/* ---------- navigation ---------- */
function stepValid(step) {
  if (step === 1) return !!state.date;
  if (step === 2) return !!state.date && state.start != null;
  if (step === 3) return state.hours != null && state.hours <= freeHoursFrom(state.date, state.start);
  if (step === 4) return validateDetails(state.details) === "";
  return true;
}
function go(step, { announceStep = true } = {}) {
  state.step = step;
  state.maxReached = Math.max(state.maxReached, step);
  renderRail();
  renderStep();
  renderSummary();
  if (announceStep) announce(`Step ${step} of 5. ${STEP_TITLES[step]}.`);
  // move focus to the step heading for screen-reader users
  const h = $("step-panel").querySelector("[data-focus]");
  if (h) h.focus();
}

/* ---------- rail ---------- */
function renderRail() {
  [...$("rail").children].forEach((li) => {
    const step = Number(li.dataset.step);
    const btn = li.querySelector("button");
    li.toggleAttribute("aria-current", state.step === step);
    if (state.step === step) li.setAttribute("aria-current", "step");
    li.dataset.done = step < state.step && stepValid(step) ? "true" : "false";
    // you can jump back to any step you've already reached
    const reachable = step <= state.maxReached;
    btn.disabled = !reachable;
    btn.onclick = () => { if (reachable) go(step); };
  });
}

/* ---------- step rendering ---------- */
function renderStep() {
  const panel = $("step-panel");
  panel.innerHTML = STEP_RENDERERS[state.step]();
  panel.dataset.anim = "in";
  // re-trigger the enter animation
  void panel.offsetWidth; panel.dataset.anim = "in";
  STEP_WIRERS[state.step]?.(panel);
}

const STEP_RENDERERS = {
  1: renderDateStep,
  2: renderTimeStep,
  3: renderDurationStep,
  4: renderDetailsStep,
  5: renderReviewStep,
};
const STEP_WIRERS = {
  1: wireDateStep,
  2: wireTimeStep,
  3: wireDurationStep,
  4: wireDetailsStep,
  5: wireReviewStep,
};

/* --- Step 1: date --- */
function renderDateStep() {
  const today = new Date();
  const cells = Array.from({ length: DAYS_SHOWN }, (_, i) => {
    const d = addDays(today, i), iso = isoDate(d);
    const soldOut = freeSlotCount(iso) === 0;
    const dow = i === 0 ? "Today" : d.toLocaleDateString("en-IN", { weekday: "short" });
    return `<button type="button" role="radio" class="date-btn" data-value="${iso}"
        aria-checked="${state.date === iso}" ${soldOut ? 'aria-disabled="true" disabled' : ""}
        aria-label="${escapeHTML(longDate(iso))}${soldOut ? ", fully booked" : ""}">
        <span class="dow">${dow}</span>
        <span class="dnum">${d.getDate()}</span>
        <span class="mon">${d.toLocaleDateString("en-IN", { month: "short" })}</span>
      </button>`;
  }).join("");
  return `
    <div class="step-head">
      <h2 data-focus tabindex="-1">${STEP_TITLES[1]}</h2>
      <p>The next ${DAYS_SHOWN} days. Days with no hours left are marked.</p>
    </div>
    <div class="date-strip" role="radiogroup" aria-label="Choose a date">${cells}</div>
    <div class="step-nav">
      <button class="btn btn-primary" id="to-2" type="button" ${state.date ? "" : "disabled"}>Continue</button>
    </div>`;
}
function wireDateStep(panel) {
  wireRadioGroup(panel.querySelector(".date-strip"), (iso) => {
    state.date = iso; state.start = null; state.hours = null;
    panel.querySelectorAll('[role="radio"]').forEach((r) => r.setAttribute("aria-checked", String(r.dataset.value === iso)));
    panel.querySelector("#to-2").disabled = false;
    renderSummary();
    announce(`${longDate(iso)} selected. ${plural(freeSlotCount(iso), "hour")} free.`);
  });
  panel.querySelector("#to-2").onclick = () => { if (stepValid(1)) go(2); };
}

/* --- Step 2: time (with loading + empty states) --- */
let timeLoadToken = 0;
function renderTimeStep() {
  // show a skeleton first; the real grid swaps in from wireTimeStep
  return `
    <div class="step-head">
      <h2 data-focus tabindex="-1">${STEP_TITLES[2]}</h2>
      <p>${escapeHTML(longDate(state.date))}. Booked and past hours can't be picked.</p>
    </div>
    <div id="slot-region" aria-busy="true">
      <div class="skeleton-grid" aria-hidden="true">${"<div class='sk'></div>".repeat(8)}</div>
      <p class="sr-only">Checking availability…</p>
    </div>
    <div class="step-nav">
      <button class="btn btn-ghost" id="back-1" type="button">Back</button>
      <button class="btn btn-primary" id="to-3" type="button" ${state.start != null ? "" : "disabled"}>Continue</button>
    </div>`;
}
function wireTimeStep(panel) {
  panel.querySelector("#back-1").onclick = () => go(1);
  panel.querySelector("#to-3").onclick = () => { if (stepValid(2)) go(3); };

  const token = ++timeLoadToken;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const delay = reduceMotion ? 0 : 420; // simulated availability fetch; real network in stage 2
  setTimeout(() => {
    if (token !== timeLoadToken || state.step !== 2) return; // user moved on
    const region = panel.querySelector("#slot-region");
    if (!region) return;
    region.removeAttribute("aria-busy");

    if (freeSlotCount(state.date) === 0) {
      region.innerHTML = `
        <div class="state">
          <span class="state-title">No hours left on this day.</span>
          <p>Every slot is booked or has passed. Try another date.</p>
          <button class="btn btn-ghost" id="empty-back" type="button">Pick another date</button>
        </div>`;
      region.querySelector("#empty-back").onclick = () => go(1);
      announce("No hours available on this day. Pick another date.");
      return;
    }

    region.innerHTML = `<div class="slot-grid" role="radiogroup" aria-label="Choose a start time">${
      openHours().map((h) => {
        const st = slotState(state.date, h);
        const note = st === "booked" ? "Booked" : st === "past" ? "Past" : "";
        return `<button type="button" role="radio" class="slot" data-value="${h}"
            data-state="${st}" aria-checked="${state.start === h}"
            ${st !== "free" ? 'aria-disabled="true" disabled' : ""}
            aria-label="${hourLabel(h)}${note ? ", " + note : ", free"}">
            ${hourLabel(h)}${note ? `<span class="slot-note">${note}</span>` : ""}
          </button>`;
      }).join("")
    }</div>`;

    wireRadioGroup(region.querySelector(".slot-grid"), (val) => {
      const h = Number(val);
      state.start = h;
      const free = freeHoursFrom(state.date, h);
      if (state.hours != null && state.hours > free) state.hours = null; // clear an now-impossible duration
      region.querySelectorAll('[role="radio"]').forEach((r) => r.setAttribute("aria-checked", String(Number(r.dataset.value) === h)));
      panel.querySelector("#to-3").disabled = false;
      renderSummary();
      announce(`${hourLabel(h)} selected. ${plural(free, "hour")} free from here.`);
    });
  }, delay);
}

/* --- Step 3: duration --- */
function renderDurationStep() {
  const free = freeHoursFrom(state.date, state.start);
  const options = [1, 2, 3, 4].map((H) => {
    const ok = H <= free;
    const sub = ok ? money(priceFor(H)) : (free > 0 ? `Only ${plural(free, "hour")} free` : "No free time");
    const tag = H === HALF_DAY_HOURS ? `<span class="tag">half day</span>` : "";
    const ends = ok ? ` · ends ${hourLabel(state.start + H)}` : "";
    return `<button type="button" role="radio" class="dur" data-value="${H}"
        aria-checked="${state.hours === H}" ${ok ? "" : 'aria-disabled="true" disabled'}
        aria-label="${plural(H, "hour")}${ok ? ", " + money(priceFor(H)) : ", unavailable"}">
        <span class="dur-main">${plural(H, "hour")} ${tag}</span>
        <span class="dur-sub">${sub}${ok ? ends : ""}</span>
      </button>`;
  }).join("");
  return `
    <div class="step-head">
      <h2 data-focus tabindex="-1">${STEP_TITLES[3]}</h2>
      <p>From ${hourLabel(state.start)} you have ${plural(free, "hour")} before a booking or closing.</p>
    </div>
    <div class="duration-row" role="radiogroup" aria-label="Choose a duration">${options}</div>
    <div class="step-nav">
      <button class="btn btn-ghost" id="back-2" type="button">Back</button>
      <button class="btn btn-primary" id="to-4" type="button" ${state.hours != null ? "" : "disabled"}>Continue</button>
    </div>`;
}
function wireDurationStep(panel) {
  panel.querySelector("#back-2").onclick = () => go(2);
  panel.querySelector("#to-4").onclick = () => { if (stepValid(3)) go(4); };
  wireRadioGroup(panel.querySelector(".duration-row"), (val) => {
    const H = Number(val); state.hours = H;
    panel.querySelectorAll('[role="radio"]').forEach((r) => r.setAttribute("aria-checked", String(Number(r.dataset.value) === H)));
    panel.querySelector("#to-4").disabled = false;
    renderSummary();
    announce(`${plural(H, "hour")}, ${money(priceFor(H))}. Ends ${hourLabel(state.start + H)}.`);
  });
}

/* --- Step 4: details --- */
function renderDetailsStep() {
  const d = state.details;
  return `
    <div class="step-head">
      <h2 data-focus tabindex="-1">${STEP_TITLES[4]}</h2>
      <p>So we know who's coming and can reach you if anything changes.</p>
    </div>
    <form id="details-form" novalidate>
      <div class="field-grid">
        <div class="field">
          <label for="f-name">Full name</label>
          <input id="f-name" name="name" type="text" autocomplete="name" value="${escapeHTML(d.name)}" aria-describedby="e-name" required>
          <span class="field-error" id="e-name" role="alert"></span>
        </div>
        <div class="field">
          <label for="f-phone">Phone</label>
          <input id="f-phone" name="phone" type="tel" autocomplete="tel" inputmode="numeric" placeholder="10 digits" value="${escapeHTML(d.phone)}" aria-describedby="e-phone" required>
          <span class="field-error" id="e-phone" role="alert"></span>
        </div>
        <div class="field wide">
          <label for="f-email">Email</label>
          <input id="f-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" value="${escapeHTML(d.email)}" aria-describedby="e-email" required>
          <span class="field-error" id="e-email" role="alert"></span>
        </div>
        <div class="field wide">
          <label for="f-purpose">What are you shooting? <span class="opt">(optional)</span></label>
          <input id="f-purpose" name="purpose" type="text" placeholder="Portfolio shoot, product stills, rehearsal…" value="${escapeHTML(d.purpose)}">
        </div>
      </div>
      <div class="step-nav">
        <button class="btn btn-ghost" id="back-3" type="button">Back</button>
        <button class="btn btn-primary" id="to-5" type="submit">Continue</button>
      </div>
    </form>`;
}
function readDetails(panel) {
  return {
    name: panel.querySelector("#f-name").value,
    phone: panel.querySelector("#f-phone").value,
    email: panel.querySelector("#f-email").value,
    purpose: panel.querySelector("#f-purpose").value,
  };
}
function fieldErrors(d) {
  const errs = {};
  if (d.name.trim().length < 2) errs.name = "Add the name the booking is under.";
  const digits = d.phone.replace(/\D/g, "").replace(/^91/, "");
  if (digits.length !== 10) errs.phone = "Enter a 10-digit phone number.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) errs.email = "That email doesn't look right.";
  return errs;
}
function validateDetails(d) { return Object.keys(fieldErrors(d)).length ? "invalid" : ""; }
function wireDetailsStep(panel) {
  panel.querySelector("#back-3").onclick = () => { state.details = readDetails(panel); go(3); };
  const showErrs = (errs) => {
    ["name", "phone", "email"].forEach((k) => {
      const input = panel.querySelector(`#f-${k}`), out = panel.querySelector(`#e-${k}`);
      if (errs[k]) { input.setAttribute("aria-invalid", "true"); out.textContent = errs[k]; }
      else { input.removeAttribute("aria-invalid"); out.textContent = ""; }
    });
  };
  // validate a field on blur, but only show its own error
  ["name", "phone", "email"].forEach((k) => {
    panel.querySelector(`#f-${k}`).addEventListener("blur", () => {
      const errs = fieldErrors(readDetails(panel));
      const input = panel.querySelector(`#f-${k}`), out = panel.querySelector(`#e-${k}`);
      if (errs[k]) { input.setAttribute("aria-invalid", "true"); out.textContent = errs[k]; }
      else { input.removeAttribute("aria-invalid"); out.textContent = ""; }
    });
  });
  panel.querySelector("#details-form").addEventListener("submit", (e) => {
    e.preventDefault();
    state.details = readDetails(panel);
    const errs = fieldErrors(state.details);
    showErrs(errs);
    if (Object.keys(errs).length) {
      const first = panel.querySelector('[aria-invalid="true"]');
      first?.focus();
      announce("Please fix the highlighted fields.", true);
      return;
    }
    go(5);
  });
}

/* --- Step 5: review + confirm (with loading and error states) --- */
function renderReviewStep() {
  const d = state.details;
  const rows = [
    ["When", `${longDate(state.date)}`],
    ["Time", `${hourLabel(state.start)} – ${hourLabel(state.start + state.hours)} (${plural(state.hours, "hour")})`],
    ["Name", d.name.trim()],
    ["Phone", d.phone.trim()],
    ["Email", d.email.trim()],
    d.purpose.trim() ? ["Shoot", d.purpose.trim()] : null,
    ["Total", money(priceFor(state.hours))],
  ].filter(Boolean);
  return `
    <div class="step-head">
      <h2 data-focus tabindex="-1">${STEP_TITLES[5]}</h2>
      <p>One last look. No payment now — you pay at the studio.</p>
    </div>
    <dl class="confirm-list">
      ${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHTML(v)}</dd></div>`).join("")}
    </dl>
    <div id="review-error"></div>
    <div class="step-nav">
      <button class="btn btn-ghost" id="back-4" type="button">Back</button>
      <button class="btn btn-primary" id="confirm-btn" type="button">
        <span class="spinner" aria-hidden="true" hidden></span>
        <span class="btn-label">Confirm booking</span>
      </button>
    </div>`;
}
function wireReviewStep(panel) {
  panel.querySelector("#back-4").onclick = () => go(4);
  const btn = panel.querySelector("#confirm-btn");
  btn.onclick = () => confirmBooking(panel, btn);
}

function confirmBooking(panel, btn) {
  const spinner = btn.querySelector(".spinner");
  const label = btn.querySelector(".btn-label");
  btn.dataset.busy = "true"; btn.setAttribute("aria-busy", "true");
  spinner.hidden = false; label.textContent = "Securing your slot…";
  announce("Securing your slot.");

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  setTimeout(() => {
    // re-check availability at the moment of writing — this is the race the
    // server will own in stage 2; here it catches a slot taken in another tab.
    const free = freeHoursFrom(state.date, state.start);
    if (free < state.hours) {
      btn.dataset.busy = "false"; btn.removeAttribute("aria-busy");
      spinner.hidden = true; label.textContent = "Confirm booking";
      const box = panel.querySelector("#review-error");
      box.innerHTML = `
        <div class="state state-error" role="alert">
          <span class="state-title">That time was just taken.</span>
          <p>Only ${plural(free, "hour")} free from ${hourLabel(state.start)} now. Pick another time or a shorter booking.</p>
          <button class="btn btn-ghost" id="err-back" type="button">Back to times</button>
        </div>`;
      box.querySelector("#err-back").onclick = () => { state.hours = null; go(2); };
      announce("That time was just taken. Please pick another.", true);
      return;
    }

    const booking = {
      ref: makeRef(), date: state.date, start: state.start, hours: state.hours,
      name: state.details.name.trim(), phone: state.details.phone.trim(),
      email: state.details.email.trim(), purpose: state.details.purpose.trim(),
      total: priceFor(state.hours), createdAt: new Date().toISOString(),
      status: "confirmed", mine: true,
    };
    const list = loadBookings(); list.push(booking); saveBookings(list);
    state.lastBooking = booking;
    showSuccess(booking);
  }, reduceMotion ? 150 : 750);
}

/* ---------- success ---------- */
function showSuccess(b) {
  $("book").hidden = true;
  const panel = $("confirmation");
  panel.hidden = false;
  $("c-ref").textContent = b.ref;
  $("c-list").innerHTML = [
    ["When", `${longDate(b.date)}, ${hourLabel(b.start)} – ${hourLabel(b.start + b.hours)}`],
    ["Duration", plural(b.hours, "hour")],
    ["Name", b.name],
    ["Total", money(b.total)],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHTML(v)}</dd></div>`).join("");
  $("gcal-link").href = gcalUrl(b);
  renderRecent();
  announce(`Booking confirmed. Your reference is ${b.ref.split("").join(" ")}.`, true);
  panel.focus();
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    panel.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}
function resetFlow() {
  state.step = 1; state.maxReached = 1; state.date = state.date; // keep date for convenience
  state.start = null; state.hours = null;
  state.details = { name: "", phone: "", email: "", purpose: "" };
  $("confirmation").hidden = true;
  $("book").hidden = false;
  // default to the first still-open day
  if (!state.date || freeSlotCount(state.date) === 0) state.date = firstOpenDate();
  go(1, { announceStep: false });
  $("book").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

/* ---------- summary (always visible current state) ---------- */
function setSummary(id, value, empty) {
  const el = $(id);
  const was = el.textContent;
  el.textContent = value;
  el.dataset.empty = empty ? "true" : "false";
  if (!empty && was !== value && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.classList.remove("pulse"); void el.offsetWidth; el.classList.add("pulse");
  }
}
function renderSummary() {
  setSummary("s-date", state.date ? compactDate(state.date) : "Not chosen", !state.date);
  if (state.start != null && state.hours != null) {
    setSummary("s-time", `${hourLabel(state.start)} – ${hourLabel(state.start + state.hours)}`, false);
  } else if (state.start != null) {
    setSummary("s-time", `From ${hourLabel(state.start)}`, false);
  } else {
    setSummary("s-time", "Not chosen", true);
  }
  setSummary("s-dur", state.hours != null ? plural(state.hours, "hour") : "Not chosen", state.hours == null);
  const total = state.hours != null ? priceFor(state.hours) : 0;
  setSummary("s-total", money(total), false);
}

/* ---------- .ics (UTC-safe; opens in Google & Apple Calendar) ---------- */
function icsFor(b) {
  const pad = (n) => String(n).padStart(2, "0");
  const start = parseISO(b.date); start.setHours(b.start, 0, 0, 0);
  const end = new Date(start.getTime() + b.hours * 3600 * 1000);
  // floating studio-local time tagged with the studio timezone
  const local = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const utc = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nila Studio//Booking//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${b.ref}@nilastudio`,
    `DTSTAMP:${utc(new Date())}`,
    `DTSTART;TZID=${STUDIO_TZ}:${local(start)}`,
    `DTEND;TZID=${STUDIO_TZ}:${local(end)}`,
    `SUMMARY:Nila Studio — ${plural(b.hours, "hour")} booking (${b.ref})`,
    "LOCATION:12th Main\\, Indiranagar\\, Bengaluru 560038",
    `DESCRIPTION:Reference ${b.ref}. Studio hire for ${plural(b.hours, "hour")}. You pay at the studio.`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}
/* A Google Calendar "add event" link — a plain outbound link, so it works
   even where a file download is blocked (e.g. an embedded preview frame). */
function gcalUrl(b) {
  const pad = (n) => String(n).padStart(2, "0");
  const start = parseISO(b.date); start.setHours(b.start, 0, 0, 0);
  const end = new Date(start.getTime() + b.hours * 3600 * 1000);
  const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `Nila Studio — studio hire (${b.ref})`,
    dates: `${stamp(start)}/${stamp(end)}`,
    ctz: STUDIO_TZ,
    location: "12th Main, Indiranagar, Bengaluru 560038",
    details: `Reference ${b.ref}. ${plural(b.hours, "hour")} of studio hire. You pay at the studio.`,
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
function downloadICS() {
  const b = state.lastBooking; if (!b) return;
  const blob = new Blob([icsFor(b)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `nila-studio-${b.ref}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- recent bookings (continuity + cancel) ---------- */
function renderRecent() {
  const mine = loadBookings().filter((b) => b.mine)
    .sort((a, b) => (b.createdAt).localeCompare(a.createdAt));
  const section = $("recent");
  if (!mine.length) { section.hidden = true; return; }
  section.hidden = false;
  $("recent-list").innerHTML = mine.map((b) => {
    const cancelled = b.status !== "confirmed";
    return `<div class="booking-row">
      <div>
        <div class="when">${escapeHTML(longDate(b.date))} · ${hourLabel(b.start)}–${hourLabel(b.start + b.hours)}</div>
        <div class="meta">${plural(b.hours, "hour")} · ${money(b.total)} · ref ${escapeHTML(b.ref)}</div>
      </div>
      <div class="grow"></div>
      <span class="pill" data-status="${cancelled ? "cancelled" : "confirmed"}">${cancelled ? "Cancelled" : "Confirmed"}</span>
      ${cancelled ? "" : `<button class="btn-link" data-cancel="${escapeHTML(b.ref)}">Cancel</button>`}
    </div>`;
  }).join("");
  $("recent-list").querySelectorAll("[data-cancel]").forEach((btn) => {
    btn.onclick = () => cancelBooking(btn.dataset.cancel);
  });
}
function cancelBooking(ref) {
  const list = loadBookings();
  const found = list.find((b) => b.ref === ref);
  if (!found || found.status !== "confirmed") return;
  found.status = "cancelled";
  saveBookings(list);
  renderRecent();
  announce(`Booking ${ref} cancelled. The slot is free again.`, true);
}

/* ---------- theme ---------- */
function applyTheme(mode) {
  if (mode === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", mode);
}
function currentTheme() {
  const set = document.documentElement.getAttribute("data-theme");
  if (set) return set;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "dark" || saved === "light") applyTheme(saved);
  $("theme-toggle").addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    applyTheme(next); localStorage.setItem(THEME_KEY, next);
    $("theme-toggle").setAttribute("aria-label", next === "dark" ? "Switch to light theme" : "Switch to dark theme");
    announce(`${next[0].toUpperCase()}${next.slice(1)} theme.`);
  });
}

/* ---------- boot ---------- */
function firstOpenDate() {
  for (let i = 0; i < DAYS_SHOWN; i++) {
    const iso = isoDate(addDays(new Date(), i));
    if (freeSlotCount(iso) > 0) return iso;
  }
  return isoDate(new Date());
}
function init() {
  seedOnce();
  initTheme();
  state.date = firstOpenDate();
  go(1, { announceStep: false });
  renderSummary();
  renderRecent();
  $("ics-btn").addEventListener("click", downloadICS);
  $("again-btn").addEventListener("click", resetFlow);
}
document.addEventListener("DOMContentLoaded", init);
