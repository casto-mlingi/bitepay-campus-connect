# Live rider tracking: run-book

What it does: the rider's phone sends its position to BitePay while an order is on the road. The counter sees
every rider on a map. The customer sees one moving dot on their order page. Nothing is sent to a map company
except the map pictures (tiles) that the browser downloads.

## Switching it on (about 5 minutes per rider)

1. **Settings → Online orders & delivery → Live tracking of riders**: switch on, Save. (Off by default.)
2. **Team → pin icon on the rider → Make tracking code.** The screen shows a *Device identifier* (20 letters and
   numbers) and the *Server URL* of your site. The code is shown once and is stored only as a hash.
3. On the rider's phone install the free **Traccar Client** app (Play Store / App Store) and type those two values.
   Suggested settings: location accuracy *Highest*, interval *20 seconds*, offline buffering *on*, allow location
   *all the time*, no battery saving for the app. The "Send to rider on WhatsApp" button sends these steps.
4. Switch the app's service on. The Team screen turns to "Phone connected" within seconds.

Company phones are best. A rider on a private phone must agree first: his position is kept only while he has an
order on the road, but the app itself runs all day.

## Database

The app creates three tables by itself the first time it needs them (same way as the SMS gateway tables):
`rider_trackers`, `rider_positions`, `rider_trail`. To create them up front, in the Coolify terminal of the app:

    psql "$DATABASE_URL" -f scripts/live-tracking.sql

Safe to run more than once. Nothing existing is changed. Positions never go into the main snapshot.

## What is kept, and for how long

* A position is stored only from "Picked up" to "Delivered" (the server drops everything else).
* Latest position per rider: one row, replaced each time. Route: one point per 15 m or per minute.
* Routes older than 30 days are deleted automatically (about once an hour while pings arrive).
* The customer sees one dot, only while *their* order is "On the way", never a phone number, speed or battery.
* "Stop tracking this rider" (Team) revokes the code at once. To wipe everything: `TRUNCATE rider_trail, rider_positions;`

## Size

About 60 riders pinging every 20 s is about 100,000 pings a day, roughly 1 per second. Each ping is one small read
and one or two small writes in its own tables. Customer pages and the counter map read every 10 s, only while the tab
is open and visible. The counter map sends one rider's route at a time.

## Map pictures

Free OpenStreetMap pictures are used unless Settings → Live tracking → *Map provider address* holds another address.
OpenStreetMap's free tile server is meant for light use. With many customers, use a paid provider (MapTiler, Stadia,
Mapbox and similar), paste its `https://…/{z}/{x}/{y}.png?key=…` address, and check its price first. The key is
visible in the browser, so restrict it to your domain in the provider's dashboard.

## Vehicle GPS trackers (later, per store)

Any tracker Traccar understands (80+ protocols) can feed the same endpoint:

1. Run a Traccar server for that store.
2. In Traccar add the tracker as a device whose *identifier* is the rider's tracking code from Team (the rider who
   uses that vehicle that day).
3. In Traccar's configuration set `forward.enable=true`, `forward.url=https://<your site>/api/public/tracking`,
   `forward.type=json`.

Not yet tested against a real Traccar server or tracker. Try one vehicle first.

## Troubleshooting

* "Code made. Waiting for the phone…": the app is not running, has no internet, or the address has a typo (it must
  start with `https://` and include `/api/public/tracking`).
* Phone connected but nothing on the map: live tracking is off in Settings, or the rider has no order "On the way".
* "Silent for N min. Call him.": the phone has not reported for 5 minutes (switched off, no data, app stopped).
* A test from any computer: `curl "https://<site>/api/public/tracking?id=<CODE>&lat=-6.79&lon=39.21"` answers `ok`,
  `ignored: <reason>` (200) or `Unknown device` (401).
