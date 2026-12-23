# Police stations and routing

Emergencies go first to the **nearest police station with an officer on duty**, much as a ride
app sends a request to the nearest driver. Officers see the route to the survivor on a Google map.
Survivors can see their nearest stations, with the route and driving time.

## How an emergency is routed

1. When a survivor presses HELP with their location shared, the server finds the three nearest
   active stations within 60 km, by straight-line distance.
2. The nearest of these with at least one officer **on duty** gets the alert first. Everyone at
   that station is alerted, and off-duty officers get it as backup, as before. The case records
   the station and its distance, and the timeline says "Sent first to …".
3. If nobody takes it within the claim deadline (10 minutes, `ESCALATION_MINUTES`), the **whole
   department** is alerted. After that the escalation continues as before: administrators by SMS,
   then super admins by SMS (see ACCOUNTABILITY.md). The station's on-duty officers who let the
   deadline pass are recorded as having missed it.
4. If there's no location, no station within 60 km, or no officer on duty at any of the nearest
   three, the department is alerted straight away, as before.

A survivor whose location arrives only after they press HELP is routed to the department, as
before. The location still reaches the officers as soon as it arrives.

## Stations

Console → **Police stations**. Administrators can see the list; the super admin manages it.

- **Find on Google Maps → By name**: type part of a station's name, such as "Kabwata". As you type,
  matching police stations from Google Maps appear with their address and exact location, and
  **Add** saves one with its location filled in. Stations already in BEKA with a similar name are
  listed first, and Google results already added are marked "Added", so nothing is added twice. If
  Google has no police station by that name, other places by that name are shown, each with a
  warning that Google doesn't list it as a police station. The suggestions come from Google Maps'
  own search, not from an AI model, so the locations are Google's, never guessed.
- **Find on Google Maps → In an area**: search around an area (from the Areas list) or a point, up to 50 km.
  Larger areas are searched in pieces automatically, because Google returns at most 20 places per
  search. Tick the real, working stations and add them.
- **Add by hand**: for a station that isn't on Google Maps.
- **Change**: set the phone, district and province, or switch a station off. A switched-off
  station gets no alerts. For stations from Google, the name, address and location come from
  Google and are refreshed automatically at least every 25 days. Google's terms allow keeping
  them for at most 30 days.

Each officer's station is set on the **People** page ("Set police station"), or by the super admin
when approving a registration. Officers can't change their own station.

## Routes

- **Officers** (console case page, and the case screen in the phone app): the driving distance and
  time to the survivor, from where they are now if they share their location, otherwise from their
  station. A Google map shows the route, and **Open in Google Maps** starts turn-by-turn
  navigation.
- **Survivors** (Resources, web and phone): **Nearest police stations** shows the three closest
  stations with driving time, a map of the route, and Call and Directions buttons. Location is
  asked for only when they use it, and the server doesn't save it.

## Setting up Google Maps

Two keys from the same Google Cloud project. A billing account is required, but Google's free
monthly allowance normally covers a project this size.

| Setting | Switch on in Google Cloud | Restrict it to | Used for |
|---|---|---|---|
| `GOOGLE_MAPS_API_KEY` | Places API (New), Routes API | those two APIs; your server's IP address | finding and refreshing stations; driving distance and time |
| `GOOGLE_MAPS_EMBED_KEY` | Maps Embed API | the Maps Embed API only | the maps shown in the web and phone apps (free) |

Without `GOOGLE_MAPS_API_KEY`, alerts are still routed to the nearest station, by straight-line
distance, and stations can still be added by hand, but there are no driving times or Google search.
Without `GOOGLE_MAPS_EMBED_KEY`, routes show the distance, time and an "Open in Google Maps"
button, but no map.

If the web server sends a Content-Security-Policy header (see SECURITY-AUDIT-2026-12.md), allow the
map frame: add `frame-src https://www.google.com;`.

The phone app needs a new build for the maps (it adds `react-native-webview`).

## What Google receives

To find stations: the area searched. For driving times: the start and end points, meaning a
station or an officer's position and the survivor's location. No names, phone numbers or case
details are sent. This is a decision to review: a survivor's location goes to Google whenever a
route to it is worked out.

## Code

- `backend/src/lib/stations.js`: nearest stations, which station goes first, search tiles, input
  checks. Pure functions, tested in `test/stations.test.js`.
- `backend/src/lib/google.js`: the Google Places and Routes calls (tested with Google stood in for).
- `backend/src/lib/routing.js`: sends a new emergency to the right station, plus the daily refresh.
- `backend/src/routes/stations.js`: the console and app endpoints. `test/stations-api.test.js`
  needs `TEST_DATABASE_URL`.
- Migration `20261218120000_police_stations`: the `PoliceStation` table (database rules: staff
  read, only the server writes), `User.station_id`, `Case.station_id` and
  `Case.station_distance_km`.
