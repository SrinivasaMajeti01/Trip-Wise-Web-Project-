// Utilities, constants and validation
const CURRENCIES = ['INR','USD','EUR','GBP','JPY','AUD','CAD','CHF','CNY','SGD','AED','THB','NZD','HKD','SEK','NOK','DKK','ZAR','MYR','IDR','KRW','BRL','MXN','TRY'];
const CATEGORIES = ['Sightseeing','Food','Shopping','Adventure','Transport','Hotel','Other'];
// activity category -> budget category
const BUDGET_GROUP = { Transport:'Transportation', Hotel:'Accommodation', Food:'Food', Sightseeing:'Activities', Adventure:'Activities', Shopping:'Shopping', Other:'Other' };
const COUNTRY_CURRENCY = { IN:'INR', US:'USD', GB:'GBP', JP:'JPY', AU:'AUD', CA:'CAD', CH:'CHF', CN:'CNY', SG:'SGD', AE:'AED', TH:'THB', NZ:'NZD', HK:'HKD', SE:'SEK', NO:'NOK', DK:'DKK', ZA:'ZAR', MY:'MYR', ID:'IDR', KR:'KRW', BR:'BRL', MX:'MXN', TR:'TRY',
  FR:'EUR', DE:'EUR', IT:'EUR', ES:'EUR', PT:'EUR', NL:'EUR', BE:'EUR', AT:'EUR', GR:'EUR', IE:'EUR', FI:'EUR' };

const $ = (selector, root = document) => root.querySelector(selector);

// Create a DOM element: h('div', {class:'card', 'data-id':1}, child, 'text')
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== false && value !== null && value !== undefined) el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const money = (n, currency) => new Intl.NumberFormat('en-IN', { style:'currency', currency }).format(n || 0);
const niceDate = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday:'short', day:'numeric', month:'short' });
const localTime = tz => {
  try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour:'2-digit', minute:'2-digit', second:'2-digit' }).format(new Date()); }
  catch { return '—'; }
};
const tripDays = trip => Math.round((new Date(trip.endDate) - new Date(trip.startDate)) / 864e5) + 1;

function debounce(fn, delay) {
  let timer;
  const wrapped = (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

// WMO weather codes -> label, icon, CSS class
function weatherInfo(code) {
  if (code === 0) return ['Clear sky', '☀️', 'sunny'];
  if (code <= 2) return ['Partly cloudy', '⛅', 'sunny'];
  if (code === 3) return ['Overcast', '☁️', 'cloudy'];
  if (code <= 48) return ['Fog', '🌫️', 'cloudy'];
  if (code <= 67) return ['Rain', '🌧️', 'rainy'];
  if (code <= 77) return ['Snow', '❄️', 'snowy'];
  if (code <= 82) return ['Rain showers', '🌦️', 'rainy'];
  if (code <= 86) return ['Snow showers', '🌨️', 'snowy'];
  return ['Thunderstorm', '⛈️', 'stormy'];
}

// Activities on the same date whose times intersect
const findOverlaps = (activity, list) =>
  list.filter(a => a.id !== activity.id && a.date === activity.date && activity.start < a.end && a.start < activity.end);

const Validate = {
  search(q) {
    if (!q) return 'Please type a city name.';
    if (q.length < 2) return 'Type at least 2 characters.';
    return '';
  },
  money({ amount, from, to }) {
    if (String(amount).trim() === '') return 'Amount is required.';
    if (!Number.isFinite(Number(amount))) return 'Amount must be a number.';
    if (Number(amount) <= 0) return 'Amount must be greater than zero.';
    if (!from || !to) return 'Select both currencies.';
    if (from === to) return 'Choose two different currencies.';
    return '';
  },
  trip(t) {
    const errors = [];
    if (!t.name) errors.push('Trip name is required.');
    if (!t.startDate) errors.push('Start date is required.');
    if (!t.endDate) errors.push('End date is required.');
    if (t.startDate && t.endDate && t.endDate < t.startDate) errors.push('End date cannot be before start date.');
    if (!(t.budget >= 0)) errors.push('Budget cannot be negative.');
    return errors.join('\n');
  },
  activity(a, trip) {
    const errors = [];
    if (!a.title) errors.push('Title is required.');
    if (!a.location) errors.push('Location is required.');
    if (!a.date) errors.push('Date is required.');
    else if (a.date < trip.startDate || a.date > trip.endDate) errors.push('Date must be within the trip dates.');
    if (!a.start) errors.push('Start time is required.');
    if (!a.end) errors.push('End time is required.');
    if (a.start && a.end && a.end <= a.start) errors.push('End time must be after start time.');
    if (!(a.cost >= 0)) errors.push('Cost cannot be negative.');
    return errors.join('\n');
  }
};

// API layer: every network request lives here
const Api = {
  async getJSON(url, signal) {
    const timeout = AbortSignal.timeout(10000);
    let response;
    try {
      response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch (error) {
      if (signal?.aborted) throw error;               // cancelled on purpose
      throw new Error('No response received from the service. Check your internet connection.');
    }
    if (!response.ok) throw new Error(`Service returned an error (${response.status}).`);
    return response.json();
  },

  async searchCities(name, signal) {
    const params = new URLSearchParams({ name, count: 8, language: 'en', format: 'json' });
    const data = await this.getJSON(`https://geocoding-api.open-meteo.com/v1/search?${params}`, signal);
    return (data.results || []).map(r => ({
      id: r.id, name: r.name, country: r.country || '', countryCode: r.country_code || '',
      region: r.admin1 || '', latitude: r.latitude, longitude: r.longitude,
      timezone: r.timezone, population: r.population || null
    }));
  },

  getWeather({ latitude, longitude }) {
    const params = new URLSearchParams({
      latitude, longitude, timezone: 'auto', forecast_days: 7,
      current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset'
    });
    return this.getJSON(`https://api.open-meteo.com/v1/forecast?${params}`);
  },

  // Frankfurter v2: returns { date, base, quote, rate }
  getRate(from, to) {
    return this.getJSON(`https://api.frankfurter.dev/v2/rate/${from}/${to}`);
  }
};

// LocalStorage layer that survives missing or corrupted data
const Store = {
  KEY: 'tripwise.v1',
  defaults: () => ({ trips: [], favourites: [], theme: 'light', activeTripId: null, destination: null }),

  isDestination(d) {
    return Boolean(d) && typeof d.name === 'string' && Number.isFinite(d.latitude) && Number.isFinite(d.longitude);
  },

  cleanTrip(t) {
    if (!t || typeof t.id !== 'string' || typeof t.name !== 'string' || !t.startDate || !t.endDate) return null;
    return {
      ...t,
      budget: Number(t.budget) || 0,
      currency: CURRENCIES.includes(t.currency) ? t.currency : 'INR',
      destinations: Array.isArray(t.destinations) ? t.destinations.filter(d => this.isDestination(d)) : [],
      activities: Array.isArray(t.activities) ? t.activities.filter(a => a && a.id && a.date && a.start && a.end) : []
    };
  },

  load() {
    try {
      const data = { ...this.defaults(), ...JSON.parse(localStorage.getItem(this.KEY) || '{}') };
      data.trips = (Array.isArray(data.trips) ? data.trips : []).map(t => this.cleanTrip(t)).filter(Boolean);
      data.favourites = (Array.isArray(data.favourites) ? data.favourites : []).filter(d => this.isDestination(d));
      if (!this.isDestination(data.destination)) data.destination = null;
      return data;
    } catch (error) {
      console.warn('Saved data was corrupted and has been reset.', error);
      return { ...this.defaults(), corrupted: true };
    }
  },

  save({ trips, favourites, theme, activeTripId, destination }) {
    try {
      localStorage.setItem(this.KEY, JSON.stringify({ trips, favourites, theme, activeTripId, destination }));
      return true;
    } catch { return false; }
  }
};

// DOM rendering: each function builds elements from the state
const Views = {
  loading(text) {
    return h('div', { class: 'state' }, h('p', {}, text), h('div', { class: 'skeleton' }));
  },
  empty(text, ...extra) { return h('div', { class: 'state' }, h('p', {}, text), extra); },
  error(message, action) {
    return h('div', { class: 'state error', role: 'alert' }, h('p', {}, message),
      h('button', { class: 'btn', 'data-action': action }, 'Retry'));
  },
  card(...children) { return h('section', { class: 'card' }, children); },
  stat(label, value) { return h('div', { class: 'stat' }, h('small', {}, label), h('strong', {}, value)); },
  button(label, action, extra = {}, style = '') {
    return h('button', { type: 'button', class: `btn ${style}`, 'data-action': action, ...extra }, label);
  },
  currencySelect(name, value) {
    return h('select', { name }, CURRENCIES.map(c => h('option', { value: c, selected: c === value }, c)));
  },

  dashboard(s) {
    const d = s.destination;
    if (!d) {
      return [this.card(this.empty('Search for a city above to see weather, local time and currency rates.',
        this.button('Start searching', 'focus-search', {}, 'primary'))),
        s.favourites.length ? this.favourites(s) : null];
    }
    const isFavourite = s.favourites.some(f => f.id === d.id);
    return [
      h('div', { class: 'section-head' },
        h('div', {}, h('h1', {}, `${d.name}, ${d.country}`),
          h('p', { class: 'muted' }, 'Local time: ', h('strong', { 'data-tz': d.timezone }, localTime(d.timezone)))),
        h('div', { class: 'row' },
          this.button(isFavourite ? '★ Favourite' : '☆ Favourite', 'favourite'),
          this.button('+ Add to trip', 'add-destination', {}, 'primary'))),
      h('div', { class: 'grid' }, this.weather(s), this.destinationInfo(d)),
      this.forecast(s),
      h('div', { class: 'grid' }, this.converter(s), this.budget(s)),
      this.itinerary(s),
      s.favourites.length ? this.favourites(s) : null
    ];
  },

  destinationInfo(d) {
    return this.card(h('h2', {}, 'Destination'), h('div', { class: 'stats' },
      this.stat('Country', d.country || '—'), this.stat('Region', d.region || '—'),
      this.stat('Latitude', d.latitude.toFixed(3)), this.stat('Longitude', d.longitude.toFixed(3)),
      this.stat('Timezone', d.timezone), this.stat('Population', d.population?.toLocaleString('en-IN') ?? 'Not available')));
  },

  weather(s) {
    const { status, data, error } = s.weather;
    if (status === 'loading') return this.card(this.loading('Loading weather information...'));
    if (status === 'error') return this.card(this.error(`Weather information could not be loaded. ${error}`, 'retry-weather'));
    if (!data) return this.card(this.empty('No weather loaded yet.', this.button('Load weather', 'retry-weather')));
    const c = data.current, day = data.daily;
    const [label, icon] = weatherInfo(c.weather_code);
    const rain = day.precipitation_probability_max[0] ?? 0;
    const tip = rain >= 50 ? '☔ Carry an umbrella and plan indoor activities.'
      : day.temperature_2m_max[0] >= 32 ? '🥤 Very hot: stay hydrated and avoid midday walks.'
      : day.temperature_2m_max[0] <= 10 ? '🧥 Cold day: pack warm layers.'
      : '🚶 Good weather for sightseeing.';
    return this.card(h('h2', {}, 'Current weather'),
      h('div', { class: 'big' }, `${icon} ${Math.round(c.temperature_2m)}°C`), h('p', {}, label),
      h('div', { class: 'stats' },
        this.stat('Wind', `${c.wind_speed_10m} km/h`), this.stat('Humidity', `${c.relative_humidity_2m}%`),
        this.stat('Rain chance', `${rain}%`), this.stat('Sunrise', day.sunrise[0].slice(11)),
        this.stat('Sunset', day.sunset[0].slice(11))),
      h('p', {}, tip), h('p', { class: 'muted' }, 'Weather data by Open-Meteo.com'));
  },

  forecast(s) {
    const { status, data } = s.weather;
    if (status === 'loading') return this.card(this.loading('Loading forecast...'));
    if (!data) return this.card(this.empty('The 7-day forecast appears once weather loads.'));
    const d = data.daily;
    return this.card(h('h2', {}, '7-day forecast'), h('div', { class: 'forecast' }, d.time.map((date, i) => {
      const [label, icon, css] = weatherInfo(d.weather_code[i]);
      return h('article', { class: `day ${css}` },
        h('h3', {}, niceDate(date)), h('p', {}, `${icon} ${label}`),
        h('p', {}, h('strong', {}, `${Math.round(d.temperature_2m_max[i])}°`), ` / ${Math.round(d.temperature_2m_min[i])}°C`),
        h('p', { class: 'muted' }, `Rain ${d.precipitation_probability_max[i] ?? 0}%`));
    })));
  },

  converter(s) {
    const { status, result, error, form } = s.currency;
    let output;
    if (status === 'loading') output = this.loading('Calculating exchange rate...');
    else if (status === 'error') output = this.error(`Currency conversion failed. ${error}`, 'retry-currency');
    else if (result) output = h('div', { class: 'stat' },
      h('h3', {}, `${money(result.amount, result.base)} = ${money(result.amount * result.rate, result.quote)}`),
      h('p', {}, `1 ${result.base} = ${result.rate} ${result.quote}`),
      h('p', { class: 'muted' }, `Rate date: ${result.date} · Frankfurter`));
    else output = this.empty('Enter an amount and press Convert.');

    return this.card(h('h2', {}, 'Currency converter'),
      h('form', { id: 'currencyForm', novalidate: true },
        h('div', { class: 'row' },
          h('label', {}, 'Amount', h('input', { name: 'amount', inputmode: 'decimal', value: form.amount })),
          h('label', {}, 'From', this.currencySelect('from', form.from)),
          h('label', {}, 'To', this.currencySelect('to', form.to))),
        h('p', { class: 'form-error', role: 'alert' }, s.currency.validation),
        h('button', { class: 'btn primary', type: 'submit', disabled: status === 'loading' }, 'Convert')),
      output);
  },

  tripPicker(s) {
    return h('label', {}, 'Active trip', h('select', { 'data-change': 'trip' },
      s.trips.map(t => h('option', { value: t.id, selected: t.id === s.activeTripId }, t.name))));
  },

  budget(s) {
    const trip = s.trips.find(t => t.id === s.activeTripId);
    if (!trip) return this.card(h('h2', {}, 'Budget'), this.empty('Create a trip to track its budget.', this.button('New trip', 'new-trip', {}, 'primary')));
    const spent = trip.activities.reduce((sum, a) => sum + a.cost, 0);
    const percent = trip.budget ? Math.round(spent / trip.budget * 100) : 0;
    const groups = trip.activities.reduce((acc, a) => {
      const key = BUDGET_GROUP[a.category] || 'Other';
      acc[key] = (acc[key] || 0) + a.cost;
      return acc;
    }, {});
    const m = n => money(n, trip.currency);
    return this.card(h('h2', {}, `Budget: ${trip.name}`),
      h('div', { class: 'stats' },
        this.stat('Total budget', m(trip.budget)), this.stat('Spent', m(spent)),
        this.stat('Remaining', m(trip.budget - spent)), this.stat('Daily average spend', m(spent / tripDays(trip))),
        this.stat('Used', trip.budget ? `${percent}%` : 'No budget set')),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': percent },
        h('div', { class: spent > trip.budget ? 'over' : '', style: `width:${Math.min(percent, 100)}%` })),
      spent > trip.budget ? h('p', { class: 'warn' }, '⚠ You are over budget.') : null,
      Object.keys(groups).length
        ? h('table', {}, h('tbody', {}, Object.entries(groups).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, m(v))))))
        : h('p', { class: 'muted' }, 'No spending yet.'),
      this.button('Edit budget', 'edit-trip', { 'data-id': trip.id }));
  },

  itinerary(s) {
    const trip = s.trips.find(t => t.id === s.activeTripId);
    if (!trip) return this.card(h('h2', {}, 'Itinerary'), this.empty('You have not created any trips yet.', this.button('Create a trip', 'new-trip', {}, 'primary')));

    const { date, category } = s.filters;
    const shown = trip.activities
      .filter(a => (!date || a.date === date) && (!category || a.category === category))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    const days = [...new Set(shown.map(a => a.date))];

    return this.card(
      h('div', { class: 'section-head' }, h('h2', {}, `Itinerary (${shown.length} activities)`),
        h('div', { class: 'row' }, this.button('+ Add activity', 'new-activity', {}, 'primary'), this.button('Print', 'print'))),
      h('p', { class: 'muted' }, `${trip.name} · ${niceDate(trip.startDate)} to ${niceDate(trip.endDate)}`),
      trip.destinations.length ? h('div', { class: 'row' }, trip.destinations.map(d =>
        h('span', { class: 'badge' }, d.name, ' ', h('button', { class: 'btn', 'data-action': 'remove-destination', 'data-id': d.id, 'aria-label': `Remove ${d.name}` }, '×')))) : null,
      h('div', { class: 'row filters' }, this.tripPicker(s),
        h('label', {}, 'Filter by date', h('input', { type: 'date', 'data-change': 'date', value: date, min: trip.startDate, max: trip.endDate })),
        h('label', {}, 'Category', h('select', { 'data-change': 'category' }, h('option', { value: '' }, 'All'),
          CATEGORIES.map(c => h('option', { selected: c === category }, c)))),
        this.button('Clear filters', 'clear-filters')),
      days.length ? days.map(day => {
        const list = shown.filter(a => a.date === day);
        const total = list.reduce((sum, a) => sum + a.cost, 0);
        return h('div', {}, h('h3', {}, `${niceDate(day)} · ${money(total, trip.currency)}`),
          list.map(a => this.activity(a, trip)));
      }) : this.empty(date ? 'No activities have been added for this date.' : 'No matching activities.'));
  },

  activity(a, trip) {
    const clashes = findOverlaps(a, trip.activities);
    return h('article', { class: `card activity ${clashes.length ? 'conflict' : ''}` },
      h('div', {}, h('strong', {}, `${a.start}–${a.end} · ${a.title}`),
        h('p', { class: 'muted' }, `${a.category} · ${a.location} · ${money(a.cost, trip.currency)}`),
        clashes.length ? h('p', { class: 'warn' }, `⚠ Overlaps with ${clashes.map(c => c.title).join(', ')}`) : null),
      h('div', { class: 'row' },
        this.button('View', 'view-activity', { 'data-id': a.id }),
        this.button('Edit', 'edit-activity', { 'data-id': a.id }),
        this.button('Delete', 'delete-activity', { 'data-id': a.id }, 'danger')));
  },

  favourites(s) {
    return this.card(h('h2', {}, 'Favourite destinations'), h('div', { class: 'row' },
      s.favourites.map(f => this.button(`★ ${f.name}, ${f.country}`, 'open-favourite', { 'data-id': f.id }))));
  },

  saved(s) {
    return [h('div', { class: 'section-head' }, h('h1', {}, 'Saved trips'), this.button('+ New trip', 'new-trip', {}, 'primary')),
      s.trips.length ? h('div', { class: 'grid' }, s.trips.map(t => this.card(
        h('h2', {}, t.name),
        h('p', {}, `${niceDate(t.startDate)} to ${niceDate(t.endDate)} (${tripDays(t)} days)`),
        h('p', { class: 'muted' }, t.destinations.map(d => d.name).join(' → ') || 'No destinations yet'),
        h('p', { class: 'muted' }, `${t.activities.length} activities · Budget ${money(t.budget, t.currency)}`),
        t.notes ? h('p', {}, t.notes) : null,
        h('p', { class: 'muted' }, `Created ${new Date(t.createdAt).toLocaleDateString('en-GB')}`),
        h('div', { class: 'actions' },
          [['Open', 'open-trip', 'primary'], ['Edit / Rename', 'edit-trip'], ['Duplicate', 'duplicate-trip'], ['Export', 'export-trip'], ['Delete', 'delete-trip', 'danger']]
            .map(([label, action, style]) => this.button(label, action, { 'data-id': t.id }, style))))))
        : this.card(this.empty('You have not created any trips yet.'))];
  },

  compare(s) {
    const { form, sides, validation } = s.compare;
    const column = (side, i) => {
      if (side.status === 'loading') return this.card(this.loading(`Loading ${form[i]}...`));
      if (side.status === 'error') return this.card(this.error(`${form[i]}: ${side.error}`, `retry-compare-${i}`));
      if (!side.data) return this.card(this.empty(`Destination ${i + 1} will appear here.`));
      const { city, weather, rate, currency } = side.data;
      const c = weather.current, d = weather.daily;
      const avg = list => Math.round(list.reduce((a, b) => a + b, 0) / list.length);
      const rows = [
        ['Current temperature', `${Math.round(c.temperature_2m)}°C`],
        ['Weather', weatherInfo(c.weather_code)[0]],
        ['Rain probability', `${d.precipitation_probability_max[0] ?? 0}%`],
        ['Timezone', city.timezone],
        ['Local time', h('span', { 'data-tz': city.timezone }, localTime(city.timezone))],
        ['Latitude, longitude', `${city.latitude.toFixed(2)}, ${city.longitude.toFixed(2)}`],
        ['Currency', currency || 'Not supported'],
        ['Conversion', !currency ? '—' : currency === 'INR' ? 'Same as INR' : rate ? `₹1,000 = ${money(1000 * rate.rate, currency)}` : 'Rate unavailable'],
        ['7-day avg high / low', `${avg(d.temperature_2m_max)}° / ${avg(d.temperature_2m_min)}°C`],
        ['7-day range', `${Math.round(Math.min(...d.temperature_2m_min))}° to ${Math.round(Math.max(...d.temperature_2m_max))}°C`]
      ];
      return this.card(h('h2', {}, `${city.name}, ${city.country}`),
        h('table', {}, h('tbody', {}, rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v))))));
    };
    return [h('h1', {}, 'Compare destinations'),
      this.card(h('form', { id: 'compareForm', novalidate: true },
        h('div', { class: 'row' },
          h('label', {}, 'First city', h('input', { name: 'a', value: form[0], placeholder: 'Paris' })),
          h('label', {}, 'Second city', h('input', { name: 'b', value: form[1], placeholder: 'London' }))),
        h('p', { class: 'form-error', role: 'alert' }, validation),
        h('button', { class: 'btn primary', type: 'submit', disabled: sides.some(x => x.status === 'loading') }, 'Compare'))),
      h('div', { class: 'grid' }, sides.map(column))];
  },

  settings(s) {
    return [h('h1', {}, 'Settings'), this.card(
      h('p', {}, `Theme: ${s.theme}`), this.button('Toggle theme', 'theme'),
      h('p', {}, `${s.trips.length} saved trips, ${s.favourites.length} favourites`),
      h('div', { class: 'row' }, this.button('Export all data', 'export-all'), this.button('Clear all data', 'clear-data', {}, 'danger')),
      h('p', { class: 'muted' }, 'Data is stored only in this browser (LocalStorage).'))];
  }
};

// Application entry: central state, actions and event handling
const saved = Store.load();

const state = {
  view: 'dashboard',
  destination: saved.destination,
  trips: saved.trips,
  favourites: saved.favourites,
  theme: saved.theme === 'dark' ? 'dark' : 'light',
  activeTripId: saved.activeTripId,
  filters: { date: '', category: '' },
  weather: { status: 'idle', data: null, error: '' },
  currency: { status: 'idle', result: null, error: '', validation: '', form: { amount: '', from: 'INR', to: 'EUR' } },
  search: { status: 'idle', results: [], error: '', open: false },
  compare: { form: ['', ''], validation: '', sides: [{ status: 'idle' }, { status: 'idle' }] },
  editing: { tripId: null, activityId: null, overlapConfirmed: false }   // which modal record
};

const activeTrip = () => state.trips.find(t => t.id === state.activeTripId) || null;
if (!activeTrip()) state.activeTripId = state.trips[0]?.id ?? null;

/* ---------- rendering ---------- */
function render() {
  document.documentElement.dataset.theme = state.theme;
  const page = state.view === 'itinerary' ? [Views.itinerary(state), Views.budget(state)] : Views[state.view](state);
  $('#main').replaceChildren(...[page].flat().filter(Boolean));
  updateChrome();
}

function updateChrome() {
  $('#selectedBadge').textContent = state.destination?.name ?? 'No destination';
  document.querySelectorAll('#sidebar [data-view]').forEach(b => {
    const active = b.dataset.view === state.view;
    b.classList.toggle('active', active);
    b.setAttribute('aria-current', active ? 'page' : 'false');
  });
  const busy = [state.weather, state.currency, state.search, ...state.compare.sides].some(x => x.status === 'loading');
  $('#loader').hidden = !busy;
}

// Change state, save it, redraw
function update(changes = {}) {
  Object.assign(state, changes);
  if (!Store.save(state)) toast('Could not save: browser storage is full or blocked.');
  render();
}

function toast(message) {
  const el = h('div', { class: 'toast' }, message);
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3500);
}

/* ---------- search (debounced + cancellable) ---------- */
let searchController;

function renderSearch() {
  const box = $('#searchResults');
  const { status, results, error, open } = state.search;
  box.hidden = !open;
  if (status === 'loading') box.replaceChildren(Views.loading('Searching destinations...'));
  else if (status === 'error') box.replaceChildren(Views.error(error, 'retry-search'));
  else if (status === 'invalid') box.replaceChildren(Views.empty(error));
  else if (!results.length) box.replaceChildren(Views.empty('No destinations found.'));
  else box.replaceChildren(...results.map(r => h('button', { type: 'button', class: 'result', 'data-action': 'select-city', 'data-id': r.id },
    h('strong', {}, r.name), h('div', { class: 'muted' }, [r.region, r.country].filter(Boolean).join(', ')))));
  updateChrome();
}

async function runSearch() {
  const query = $('#searchInput').value.trim();
  searchController?.abort();                       // cancel the older request
  const problem = Validate.search(query);
  if (problem) {
    state.search = { status: 'invalid', results: [], error: problem, open: true };
    return renderSearch();
  }
  const controller = searchController = new AbortController();
  state.search = { status: 'loading', results: [], error: '', open: true };
  renderSearch();
  try {
    const results = await Api.searchCities(query, controller.signal);
    if (controller.signal.aborted) return;
    state.search = { status: 'success', results, error: '', open: true };
  } catch (error) {
    if (controller.signal.aborted) return;
    state.search = { status: 'error', results: [], error: error.message, open: true };
  }
  renderSearch();
}
const debouncedSearch = debounce(runSearch, 450);

function closeSearch() {
  debouncedSearch.cancel();
  searchController?.abort();
  state.search = { status: 'idle', results: [], error: '', open: false };
  renderSearch();
}

/* ---------- weather and currency ---------- */
let weatherRequest = 0;
async function loadWeather() {
  if (!state.destination) return;
  const request = ++weatherRequest;
  state.weather = { status: 'loading', data: null, error: '' };
  render();
  let next;
  try {
    next = { status: 'success', data: await Api.getWeather(state.destination), error: '' };
  } catch (error) {
    next = { status: 'error', data: null, error: error.message };
  }
  if (request !== weatherRequest) return;          // a newer city was picked
  state.weather = next;
  render();
}

let rateRequest = 0;
async function convert() {
  const { form } = state.currency;
  const validation = Validate.money(form);
  if (validation) {
    Object.assign(state.currency, { validation, result: null, status: 'idle' });
    return render();
  }
  const request = ++rateRequest;
  const amount = Number(form.amount);
  Object.assign(state.currency, { status: 'loading', validation: '', error: '' });
  render();
  try {
    const data = await Api.getRate(form.from, form.to);
    if (request !== rateRequest) return;
    Object.assign(state.currency, { status: 'success', result: { ...data, amount } });
  } catch (error) {
    if (request !== rateRequest) return;
    Object.assign(state.currency, { status: 'error', result: null, error: error.message });
  }
  render();
}

function selectDestination(destination) {
  const currency = COUNTRY_CURRENCY[destination.countryCode];
  if (currency) state.currency.form.to = currency === state.currency.form.from ? 'USD' : currency;
  state.currency.result = null;
  state.currency.status = 'idle';
  closeSearch();
  $('#searchInput').value = '';
  update({ destination, view: 'dashboard' });
  loadWeather();
  if (state.currency.form.amount) convert();
}

/* ---------- comparison ---------- */
async function loadSide(i) {
  const name = state.compare.form[i].trim();
  state.compare.sides[i] = { status: 'loading' };
  render();
  try {
    const [city] = await Api.searchCities(name);
    if (!city) throw new Error('No destination found.');
    const currency = COUNTRY_CURRENCY[city.countryCode] || null;
    const [weather, rate] = await Promise.all([
      Api.getWeather(city),
      currency && currency !== 'INR' ? Api.getRate('INR', currency).catch(() => null) : null
    ]);
    state.compare.sides[i] = { status: 'success', data: { city, weather, rate, currency } };
  } catch (error) {
    state.compare.sides[i] = { status: 'error', error: error.message };
  }
  render();
}

function runCompare() {
  const problem = state.compare.form.map(v => Validate.search(v.trim())).find(Boolean);
  state.compare.validation = problem || '';
  if (problem) return render();
  Promise.all([loadSide(0), loadSide(1)]);         // both at the same time
}

/* ---------- trips and activities ---------- */
function openTripModal(id = null) {
  const trip = state.trips.find(t => t.id === id);
  const form = $('#tripForm');
  form.reset();
  $('.form-error', form).textContent = '';
  state.editing.tripId = trip?.id ?? null;
  $('#tripTitle').textContent = trip ? 'Edit trip' : 'New trip';
  const values = trip || { name: state.destination ? `${state.destination.name} trip` : '', currency: 'INR' };
  for (const key of ['name', 'startDate', 'endDate', 'budget', 'currency', 'notes']) form.elements[key].value = values[key] ?? '';
  $('#tripModal').showModal();
}

function submitTrip(form) {
  const f = Object.fromEntries(new FormData(form));
  const data = { ...f, name: f.name.trim(), budget: Number(f.budget || 0) };
  const old = state.trips.find(t => t.id === state.editing.tripId);
  let error = Validate.trip(data);
  if (!error && old?.activities.some(a => a.date < data.startDate || a.date > data.endDate))
    error = 'Some activities fall outside these dates. Edit or delete them first.';
  if (error) return void ($('.form-error', form).textContent = error);

  const trip = old ? { ...old, ...data }
    : { id: uid(), ...data, destinations: state.destination ? [state.destination] : [], activities: [], createdAt: new Date().toISOString() };
  const trips = old ? state.trips.map(t => t.id === trip.id ? trip : t) : [...state.trips, trip];
  $('#tripModal').close();
  update({ trips, activeTripId: trip.id, filters: { date: '', category: '' } });
  toast('Trip saved.');
}

function openActivityModal(id = null) {
  const trip = activeTrip();
  if (!trip) return openTripModal();
  const activity = trip.activities.find(a => a.id === id);
  const form = $('#activityForm');
  form.reset();
  $('.form-error', form).textContent = '';
  Object.assign(state.editing, { activityId: activity?.id ?? null, overlapConfirmed: false });
  $('#activityTitle').textContent = activity ? 'Edit activity' : 'Add activity';
  form.elements.date.min = trip.startDate;
  form.elements.date.max = trip.endDate;
  const values = activity || { date: state.filters.date || trip.startDate, category: 'Sightseeing', cost: 0 };
  for (const key of ['title', 'location', 'date', 'category', 'start', 'end', 'cost', 'notes']) form.elements[key].value = values[key] ?? '';
  $('#activityModal').showModal();
}

function submitActivity(form) {
  const trip = activeTrip();
  const f = Object.fromEntries(new FormData(form));
  const activity = { ...f, id: state.editing.activityId || uid(), title: f.title.trim(), location: f.location.trim(), cost: Number(f.cost || 0) };
  const errorBox = $('.form-error', form);
  const error = Validate.activity(activity, trip);
  if (error) return void (errorBox.textContent = error);

  const clashes = findOverlaps(activity, trip.activities);
  const signature = activity.date + activity.start + activity.end;
  if (clashes.length && state.editing.overlapConfirmed !== signature) {
    state.editing.overlapConfirmed = signature;
    errorBox.textContent = `This overlaps with ${clashes.map(c => `${c.title} (${c.start}–${c.end})`).join(', ')}.\nPress Save again to keep it anyway.`;
    return;
  }
  const exists = trip.activities.some(a => a.id === activity.id);
  trip.activities = exists ? trip.activities.map(a => a.id === activity.id ? activity : a) : [...trip.activities, activity];
  $('#activityModal').close();
  update();
  toast(exists ? 'Activity updated.' : 'Activity added.');
}

function showActivity(id) {
  const trip = activeTrip();
  const a = trip.activities.find(x => x.id === id);
  const rows = [['Date', niceDate(a.date)], ['Time', `${a.start}–${a.end}`], ['Location', a.location],
    ['Category', a.category], ['Cost', money(a.cost, trip.currency)], ['Notes', a.notes || 'None']];
  $('#detailBody').replaceChildren(h('h2', {}, a.title),
    ...rows.map(([k, v]) => h('p', {}, h('strong', {}, `${k}: `), v)),
    h('div', { class: 'actions' }, Views.button('Close', 'close-modal')));
  $('#detailModal').showModal();
}

function download(filename, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  h('a', { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
}

/* ---------- event delegation ---------- */
const actions = {
  nav: ({ view }) => { update({ view }); if (view === 'dashboard' && state.destination && !state.weather.data) loadWeather(); },
  'focus-search': () => $('#searchInput').focus(),
  theme: () => update({ theme: state.theme === 'dark' ? 'light' : 'dark' }),
  refresh: () => {
    if (!state.destination) return toast('Select a destination first.');
    loadWeather();
    if (state.currency.result) convert();
  },
  'retry-search': () => runSearch(),
  'retry-weather': () => loadWeather(),
  'retry-currency': () => convert(),
  'retry-compare-0': () => loadSide(0),
  'retry-compare-1': () => loadSide(1),
  'select-city': ({ id }) => selectDestination(state.search.results.find(r => String(r.id) === id)),
  'open-favourite': ({ id }) => selectDestination(state.favourites.find(f => String(f.id) === id)),
  favourite: () => {
    const d = state.destination;
    const has = state.favourites.some(f => f.id === d.id);
    update({ favourites: has ? state.favourites.filter(f => f.id !== d.id) : [...state.favourites, d] });
  },
  'add-destination': () => {
    const trip = activeTrip();
    if (!trip) return openTripModal();
    if (trip.destinations.some(d => d.id === state.destination.id)) return toast('Already in this trip.');
    trip.destinations.push(state.destination);
    update();
    toast(`Added to ${trip.name}.`);
  },
  'remove-destination': ({ id }) => {
    const trip = activeTrip();
    trip.destinations = trip.destinations.filter(d => String(d.id) !== id);
    update();
  },
  'new-trip': () => openTripModal(),
  'edit-trip': ({ id }) => openTripModal(id),
  'open-trip': ({ id }) => {
    const trip = state.trips.find(t => t.id === id);
    const destination = trip.destinations[0];
    update({ activeTripId: id, filters: { date: '', category: '' }, view: destination ? 'dashboard' : 'itinerary' });
    if (destination) selectDestination(destination);
  },
  'duplicate-trip': ({ id }) => {
    const copy = structuredClone(state.trips.find(t => t.id === id));
    Object.assign(copy, { id: uid(), name: `${copy.name} (copy)`, createdAt: new Date().toISOString() });
    update({ trips: [...state.trips, copy] });
  },
  'delete-trip': ({ id }) => {
    if (!confirm('Delete this trip?')) return;
    const trips = state.trips.filter(t => t.id !== id);
    update({ trips, activeTripId: activeTrip()?.id === id ? trips[0]?.id ?? null : state.activeTripId });
  },
  'export-trip': ({ id }) => download('tripwise-trip.json', state.trips.find(t => t.id === id)),
  'export-all': () => download('tripwise-data.json', { trips: state.trips, favourites: state.favourites }),
  'clear-data': () => {
    if (!confirm('Delete all trips and favourites?')) return;
    update({ trips: [], favourites: [], activeTripId: null, destination: null });
  },
  'new-activity': () => openActivityModal(),
  'edit-activity': ({ id }) => openActivityModal(id),
  'view-activity': ({ id }) => showActivity(id),
  'delete-activity': ({ id }) => {
    if (!confirm('Delete this activity?')) return;
    const trip = activeTrip();
    trip.activities = trip.activities.filter(a => a.id !== id);
    update();
    toast('Activity deleted.');
  },
  'clear-filters': () => update({ filters: { date: '', category: '' } }),
  'close-modal': (_, el) => el.closest('dialog').close(),
  print: () => window.print()
};

document.addEventListener('click', event => {
  const el = event.target.closest('[data-action]');
  if (el) {
    event.preventDefault();
    actions[el.dataset.action]?.(el.dataset, el);
  } else if (!event.target.closest('.search')) closeSearch();
});

document.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'searchForm') { debouncedSearch.cancel(); runSearch(); }
  if (form.id === 'currencyForm') convert();
  if (form.id === 'compareForm') runCompare();
  if (form.id === 'tripForm') submitTrip(form);
  if (form.id === 'activityForm') submitActivity(form);
});

document.addEventListener('input', ({ target }) => {
  if (target.id === 'searchInput') {
    searchController?.abort();
    if (target.value.trim().length >= 2) debouncedSearch(); else closeSearch();
  }
  if (target.form?.id === 'currencyForm') {
    state.currency.form[target.name] = target.value;
    state.currency.result = null;                  // old result no longer matches the form
  }
  if (target.form?.id === 'compareForm') state.compare.form[target.name === 'a' ? 0 : 1] = target.value;
});

document.addEventListener('change', ({ target }) => {
  const type = target.dataset.change;
  if (type === 'trip') update({ activeTripId: target.value, filters: { date: '', category: '' } });
  if (type === 'date' || type === 'category') update({ filters: { ...state.filters, [type]: target.value } });
});

document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSearch(); });

/* ---------- start ---------- */
document.querySelectorAll('[data-currencies]').forEach(s => s.append(...CURRENCIES.map(c => h('option', {}, c))));
$('#activityForm').elements.category.append(...CATEGORIES.map(c => h('option', {}, c)));
setInterval(() => document.querySelectorAll('[data-tz]').forEach(el => el.textContent = localTime(el.dataset.tz)), 1000);

render();
updateChrome();
if (saved.corrupted) toast('Saved data was damaged, so TripWise started fresh.');
if (state.destination) loadWeather();
