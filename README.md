# Nila Studio — booking flow

A working studio-hire booking page: pick a date, pick a start time, choose a duration, confirm. Availability, double-booking checks, booking references, `.ics` calendar files and cancellation all run on the page, with bookings kept in the browser's `localStorage`.

Built as a demo for the FloNeo Full Stack Development internship, where applicants are asked to build and publish something small but real.

## What it does

- **Live availability.** Hourly slots from 09:00 to 20:00, fourteen days out. Slots already booked, or already past, cannot be picked.
- **No double booking.** A booking blocks the hours it covers, and the duration choices shrink to the hours actually free from the start time you picked.
- **Pricing.** ₹1,200 an hour, ₹4,200 for four hours (half day). The total is shown before you confirm.
- **References.** Each booking gets a reference like `NS-K7P2Q`, shown on the confirmation panel.
- **Calendar file.** "Add to calendar" downloads a `.ics` with the date, time and reference.
- **Cancellation.** "My bookings" lists what you booked in this browser and cancels any confirmed slot, which frees it on the calendar immediately.
- **Studio calendar.** Seven-day view of booked hours, read from the same data.

## Running it

No build step, no dependencies. Open `index.html`, or serve the folder:

```
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Files

| File | What it is |
| --- | --- |
| `index.html` | Page structure and the booking form |
| `styles.css` | All styling, responsive down to phone width |
| `app.js` | Availability logic, validation, storage, `.ics` export |

## Known limitations

- Bookings live in the browser that made them (`localStorage`), so two devices do not share a diary. A real deployment would post to a server with a database; this demo keeps the flow honest without pretending to have one.
- Three bookings are seeded on first visit so the calendar and the conflict checks have something to work against. Clear site data to start empty.
- No payment step: the studio takes payment at the door, which is stated on the page.
