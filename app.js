/* Nila Studio booking flow.
   All state lives in this browser (localStorage), which is enough for a working demo:
   availability, double-booking checks, references, cancellation and .ics export are real. */

const OPEN_HOUR = 9;          // first start time
const CLOSE_HOUR = 21;        // studio closes, so the last start is 20:00
const RATE_PER_HOUR = 1200;
const HALF_DAY_HOURS = 4;
const HALF_DAY_RATE = 4200;
const DAYS_SHOWN = 14;
const STORE_KEY = "nilastudio.bookings.v1";
const SEED_KEY = "nilastudio.seeded.v1";

const $ = (id) => document.getElementById(id);

const state = {
  date: null,      // "YYYY-MM-DD"
  start: null,     // hour number
  hours: 1,
  lastBooking: null,
};

/* ---------- storage ---------- */

function loadBookings() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveBookings(list) {
  localStorage.setItem(STORE_KEY, JSON.stringify(list));
}

function allBookings() {
  return loadBookings().filter((b) => b.status === "confirmed");
}

/* Two bookings that already exist in the studio diary, so the calendar and the
   conflict checks have something to work against on a first visit. */
function seedOnce() {
  if (localStorage.getItem(SEED_KEY)) return;
  const seeds = [
    { dayOffset: 1, start: 10, hours: 2, name: "R. Menon", purpose: "Portfolio shoot" },
    { dayOffset: 2, start: 15, hours: 3, name: "K. Iyer", purpose: "Product stills" },
    { dayOffset: 4, start: 9, hours: 1, name: "Studio class", purpose: "Lighting workshop" },
  ];
  const existing = loadBookings();
  const seeded = seeds.map((s) => ({
    ref: makeRef(),
    date: isoDate(addDays(new Date(), s.dayOffset)),
    start: s.start,
    hours: s.hours,
    name: s.name,
    phone: "",
    email: "",
    purpose: s.purpose,
    total: priceFor(s.hours),
    createdAt: new Date().toISOString(),
    status: "confirmed",
    mine: false,
  }));
  saveBookings([...existing, ...seeded]);
  localStorage.setItem(SEED_KEY, "1");
}

/* ---------- dates ---------- */

function addDays(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + n);
  return d;
}

function isoDate(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function parseISO(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function longDate(iso) {
  return parseISO(iso).toLocaleDateString("en-IN", {
    weekday: "long", day: "numeric", month: "long",
  });
}

function shortDate(iso) {
  return parseISO(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function hourLabel(h) {
  return `${String(h).padStart(2, "0")}:00`;
}

function money(n) {
  return "₹" + n.toLocaleString("en-IN");
}

function priceFor(hours) {
  return hours >= HALF_DAY_HOURS ? HALF_DAY_RATE : hours * RATE_PER_HOUR;
}

/* ---------- availability ---------- */

function overlaps(booking, hour) {
  return hour >= booking.start && hour < booking.start + booking.hours;
}

function isHourBooked(dateISO, hour, ignoreRef) {
  return allBookings().some(
    (b) => b.date === dateISO && b.ref !== ignoreRef && overlaps(b, hour)
  );
}

function isHourPast(dateISO, hour) {
  const slotStart = parseISO(dateISO);
  slotStart.setHours(hour, 0, 0, 0);
  // a slot needs at least an hour of notice
  return slotStart.getTime() - Date.now() < 60 * 60 * 1000;
}

function freeHoursFrom(dateISO, start) {
  let free = 0;
  for (let h = start; h < CLOSE_HOUR; h++) {
    if (isHourBooked(dateISO, h) || isHourPast(dateISO, h)) break;
    free++;
  }
  return free;
}

/* ---------- render: dates ---------- */

function renderDates() {
  const strip = $("date-strip");
  strip.innerHTML = "";
  const today = new Date();

  for (let i = 0; i < DAYS_SHOWN; i++) {
    const d = addDays(today, i);
    const iso = isoDate(d);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "date-btn";
    btn.setAttribute("aria-pressed", String(state.date === iso));
    btn.dataset.date = iso;
    const dow = i === 0 ? "Today" : d.toLocaleDateString("en-IN", { weekday: "short" });
    btn.innerHTML = `<span class="dow">${dow}</span><span class="dnum">${d.getDate()}</span><span class="mon">${d.toLocaleDateString("en-IN", { month: "short" })}</span>`;
    const openSlots = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, k) => OPEN_HOUR + k)
      .filter((h) => !isHourBooked(iso, h) && !isHourPast(iso, h));
    btn.disabled = openSlots.length === 0;
    btn.addEventListener("click", () => {
      state.date = iso;
      state.start = null;
      state.hours = 1;
      renderDates();
      renderSlots();
      renderSummary();
    });
    strip.appendChild(btn);
  }
}

/* ---------- render: slots ---------- */

function renderSlots() {
  const grid = $("slot-grid");
  grid.innerHTML = "";

  if (!state.date) {
    grid.innerHTML = `<p class="empty">Pick a date to see open hours.</p>`;
    return;
  }

  for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slot";
    btn.textContent = hourLabel(h);
    const booked = isHourBooked(state.date, h);
    const past = isHourPast(state.date, h);
    btn.disabled = booked || past;
    btn.setAttribute("aria-pressed", String(state.start === h));
    if (booked) btn.title = "Already booked";
    if (past) btn.title = "This time has passed";
    btn.addEventListener("click", () => {
      state.start = h;
      const free = freeHoursFrom(state.date, h);
      if (state.hours > free) state.hours = Math.max(1, free);
      renderSlots();
      renderDuration();
      renderSummary();
    });
    grid.appendChild(btn);
  }
}

/* ---------- render: duration ---------- */

function renderDuration() {
  const row = $("duration-row");
  const free = state.date && state.start ? freeHoursFrom(state.date, state.start) : 0;

  Array.from(row.querySelectorAll(".dur")).forEach((btn) => {
    const hours = Number(btn.dataset.hours);
    btn.setAttribute("aria-pressed", String(state.hours === hours));
    btn.disabled = !state.start || hours > free;
    btn.onclick = () => {
      state.hours = hours;
      renderDuration();
      renderSummary();
    };
  });

  $("slot-hint").textContent = state.start
    ? `${free} hour${free === 1 ? "" : "s"} free from ${hourLabel(state.start)}.`
    : "Grey slots are already booked or have passed.";
}

/* ---------- render: summary ---------- */

function renderSummary() {
  const ready = Boolean(state.date && state.start);

  $("s-date").textContent = state.date ? longDate(state.date) : "—";
  $("s-time").textContent = ready
    ? `${hourLabel(state.start)} – ${hourLabel(state.start + state.hours)}`
    : "—";
  $("s-dur").textContent = ready
    ? `${state.hours} hour${state.hours === 1 ? "" : "s"}`
    : "—";
  $("s-total").textContent = ready ? money(priceFor(state.hours)) : "₹0";
  $("confirm-btn").disabled = !ready;
}

/* ---------- booking ---------- */

function makeRef() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  bytes.forEach((b) => { out += alphabet[b % alphabet.length]; });
  return "NS-" + out;
}

function showError(message) {
  const el = $("form-error");
  if (!message) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.textContent = message;
  el.hidden = false;
}

function validate(details) {
  if (!state.date || !state.start) return "Pick a date and a start time first.";
  if (details.name.trim().length < 2) return "Add the name the booking is under.";
  const digits = details.phone.replace(/\D/g, "").replace(/^91/, "");
  if (digits.length !== 10) return "Enter a 10-digit phone number, or leave it out of the demo.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())) return "That email doesn't look right.";
  const free = freeHoursFrom(state.date, state.start);
  if (free < state.hours) {
    return `Only ${free} hour${free === 1 ? "" : "s"} free from ${hourLabel(state.start)}. Pick another time or a shorter booking.`;
  }
  return "";
}

function confirmBooking() {
  const details = {
    name: $("f-name").value,
    phone: $("f-phone").value,
    email: $("f-email").value,
    purpose: $("f-purpose").value,
  };

  const problem = validate(details);
  if (problem) {
    showError(problem);
    return;
  }
  showError("");

  const booking = {
    ref: makeRef(),
    date: state.date,
    start: state.start,
    hours: state.hours,
    name: details.name.trim(),
    phone: details.phone.trim(),
    email: details.email.trim(),
    purpose: details.purpose.trim(),
    total: priceFor(state.hours),
    createdAt: new Date().toISOString(),
    status: "confirmed",
    mine: true,
  };

  const list = loadBookings();
  list.push(booking);
  saveBookings(list);
  state.lastBooking = booking;

  renderConfirmation(booking);
  renderSlots();
  renderDuration();
  renderBookings();
  renderCalendar();

  state.start = null;
  state.hours = 1;
  renderSummary();
  $("confirmation").scrollIntoView({ behavior: "smooth", block: "center" });
}

function renderConfirmation(b) {
  const panel = $("confirmation");
  panel.hidden = false;
  $("c-ref").textContent = b.ref;
  $("c-list").innerHTML = [
    ["When", `${longDate(b.date)}, ${hourLabel(b.start)} – ${hourLabel(b.start + b.hours)}`],
    ["Duration", `${b.hours} hour${b.hours === 1 ? "" : "s"}`],
    ["Name", b.name],
    ["Total", money(b.total)],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHTML(v)}</dd></div>`).join("");
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/* ---------- .ics ---------- */

function icsFor(b) {
  const pad = (n) => String(n).padStart(2, "0");
  const start = parseISO(b.date);
  start.setHours(b.start, 0, 0, 0);
  const end = new Date(start.getTime() + b.hours * 3600 * 1000);
  const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nila Studio//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${b.ref}@nilastudio`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART;TZID=Asia/Kolkata:${stamp(start)}`,
    `DTEND;TZID=Asia/Kolkata:${stamp(end)}`,
    `SUMMARY:Nila Studio — ${b.hours}h booking (${b.ref})`,
    "LOCATION:12th Main\\, Indiranagar\\, Bengaluru 560038",
    `DESCRIPTION:Reference ${b.ref}. Studio hire for ${b.hours} hour(s).`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

function downloadICS() {
  const b = state.lastBooking;
  if (!b) return;
  const blob = new Blob([icsFor(b)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `nila-studio-${b.ref}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- my bookings ---------- */

function cancelBooking(ref) {
  const list = loadBookings();
  const found = list.find((b) => b.ref === ref);
  if (!found) return;
  if (!window.confirm(`Cancel ${longDate(found.date)} at ${hourLabel(found.start)}? The slot goes back on the calendar.`)) return;
  found.status = "cancelled";
  saveBookings(list);
  renderBookings();
  renderCalendar();
  renderDates();
  renderSlots();
  renderDuration();
  renderSummary();
}

function renderBookings() {
  const wrap = $("bookings-list");
  const mine = loadBookings().filter((b) => b.mine).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  if (!mine.length) {
    wrap.innerHTML = `<p class="empty">No bookings yet. Yours will show here with a reference you can cancel.</p>`;
    return;
  }

  wrap.innerHTML = mine.map((b) => {
    const cancelled = b.status !== "confirmed";
    return `
      <div class="booking-row">
        <div>
          <div class="when">${escapeHTML(longDate(b.date))} · ${hourLabel(b.start)}–${hourLabel(b.start + b.hours)}</div>
          <div class="meta">${escapeHTML(b.name)} · ${b.hours}h · ${money(b.total)} · ref ${escapeHTML(b.ref)}</div>
        </div>
        <div class="spacer"></div>
        <span class="pill ${cancelled ? "cancelled" : ""}">${cancelled ? "Cancelled" : "Confirmed"}</span>
        ${cancelled ? "" : `<button class="link-btn" data-cancel="${escapeHTML(b.ref)}">Cancel</button>`}
      </div>`;
  }).join("");

  wrap.querySelectorAll("[data-cancel]").forEach((btn) => {
    btn.addEventListener("click", () => cancelBooking(btn.dataset.cancel));
  });
}

/* ---------- calendar ---------- */

function renderCalendar() {
  const grid = $("calendar-grid");
  const today = new Date();
  const rows = [];

  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    const iso = isoDate(d);
    const cells = [];
    for (let h = OPEN_HOUR; h < CLOSE_HOUR; h++) {
      const hit = allBookings().find((b) => b.date === iso && overlaps(b, h));
      const cls = hit ? (hit.mine ? "cell mine" : "cell taken") : "cell";
      const label = hit ? `${hourLabel(h)} ${hit.mine ? "your booking" : "booked"}` : `${hourLabel(h)} free`;
      cells.push(`<span class="${cls}" title="${escapeHTML(label)}"></span>`);
    }
    rows.push(`
      <div class="cal-row">
        <div class="cal-day">${i === 0 ? "Today" : d.toLocaleDateString("en-IN", { weekday: "short" })} ${d.getDate()} ${d.toLocaleDateString("en-IN", { month: "short" })}
          <span>${iso}</span>
        </div>
        <div class="bar">${cells.join("")}</div>
      </div>`);
  }

  grid.innerHTML = rows.join("") + `
    <div class="legend">
      <span><i style="background:#efe9e0"></i> free</span>
      <span><i style="background:#b95c37"></i> booked</span>
      <span><i style="background:#1f4d3d"></i> yours</span>
    </div>`;
}

/* ---------- boot ---------- */

function init() {
  seedOnce();

  // default to the first date that still has hours today, else tomorrow
  const todayISO = isoDate(new Date());
  const todayOpen = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, k) => OPEN_HOUR + k)
    .some((h) => !isHourBooked(todayISO, h) && !isHourPast(todayISO, h));
  state.date = todayOpen ? todayISO : isoDate(addDays(new Date(), 1));

  renderDates();
  renderSlots();
  renderDuration();
  renderSummary();
  renderBookings();
  renderCalendar();

  $("confirm-btn").addEventListener("click", confirmBooking);
  $("ics-btn").addEventListener("click", downloadICS);
  $("again-btn").addEventListener("click", () => {
    $("confirmation").hidden = true;
    $("f-name").value = "";
    $("f-phone").value = "";
    $("f-email").value = "";
    $("f-purpose").value = "";
    $("book").scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

document.addEventListener("DOMContentLoaded", init);
