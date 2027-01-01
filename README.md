# TripWise — Smart Travel Planner

## Description and problem statement
Travel details are usually spread across weather sites, currency converters and notes. TripWise puts destination search, forecast, currency conversion, itinerary and budget in one single-page app (HTML, CSS, vanilla JavaScript).

## How to run
No build step. Open `index.html` in a current browser, or use VS Code "Live Server". An internet connection is needed for the APIs.

## Features
- Destination search (debounced, with request cancellation)
- Current weather, 7-day forecast, weather-based suggestion, local time
- Currency converter with validation and retry
- Trips: create, open, rename, edit dates, duplicate, delete
- Itinerary: add, view, edit, delete, filter by date and category, sorted by time
- Budget totals, remaining, daily average, category breakdown, progress bar
- Loading, error and empty states; toasts; responsive layout

## Advanced features
Destination comparison, debounced search, request cancellation, overlap detection, multiple destinations per trip, JSON export, print, dark mode, budget analytics, weather suggestions, favourites, trip duplication.

## APIs used
- Open-Meteo Geocoding: https://open-meteo.com/en/docs/geocoding-api
- Open-Meteo Weather: https://open-meteo.com/en/docs (attribution: Weather data by Open-Meteo.com)
- Frankfurter v2: https://frankfurter.dev

## Files
| File | Responsibility |
|---|---|
| index.html | Layout and modals |
| style.css | Styling, themes, responsive and print rules |
| script.js | All JavaScript, in order: utilities and validation, API, storage, views, app (state and events) |

## DOM manipulation
The `h()` helper uses `createElement`, `setAttribute` and `append`. `replaceChildren` redraws the current view from state. One delegated `click` listener reads `data-action` and `data-id`.

## Asynchronous JavaScript
`async/await` with `fetch`; `AbortController` cancels old searches; a 10 second timeout; `Promise.all` loads both comparison cities together; request counters stop old weather or rate responses replacing newer ones; `setTimeout` powers the debounce.

## LocalStorage
Trips (with destinations, activities, budget, notes), favourites, theme, last trip and destination are saved under `tripwise.v1`. Damaged data is detected and reset or filtered.

## Validation and error handling
Search, currency, trip and activity forms are validated before saving. Activities must fall within trip dates. Overlaps show a warning and need a second Save. Failed requests show a message with Retry.

## Responsive behaviour
Below 760px the sidebar becomes a bottom bar, cards stack and the forecast scrolls sideways.

## Known limitations
- Data stays in one browser; there is no login or sync.
- Comparison uses the first search match for each city name.
- The currency list is a fixed set of common currencies.
- No drag-and-drop or map.

## Future improvements
Drag-and-drop ordering, map view, offline support, data import.

## Screenshots
Add your screenshots here.