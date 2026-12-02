// Minimal JSON-file persistence.
// This is intentionally simple so the backend runs anywhere with zero setup
// (no database server, no native bindings to compile). For real production
// scale, swap this out for Postgres/MySQL/Mongo — the function signatures
// below are the only thing the rest of the app touches, so that swap is
// localized to this one file.

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data.json');

const DEFAULT_GHATS = [
  { id: 'ram', name: 'Ram Ghat', lat: 19.9975, lng: 73.7898, level: 88, cap: 130000 },
  { id: 'panchavati', name: 'Panchavati Ghat', lat: 20.0012, lng: 73.7889, level: 64, cap: 90000 },
  { id: 'naroshankar', name: 'Naroshankar Ghat', lat: 19.9968, lng: 73.7893, level: 58, cap: 75000 },
  { id: 'tapovan', name: 'Tapovan Ghat', lat: 20.0067, lng: 73.7826, level: 41, cap: 50000 },
  { id: 'sundar', name: 'Sundar Narayan', lat: 19.9958, lng: 73.7902, level: 34, cap: 40000 },
  { id: 'ahilya', name: 'Ahilya Ghat', lat: 19.9980, lng: 73.7885, level: 22, cap: 30000 },
];

function defaultData() {
  return { ghats: DEFAULT_GHATS, sos: [], alerts: [], profiles: {}, groups: {} };
}

function load() {
  if (!fs.existsSync(DATA_FILE)) {
    save(defaultData());
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    console.warn('data.json corrupted, resetting:', e.message);
    const fresh = defaultData();
    save(fresh);
    return fresh;
  }
}

function save(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

module.exports = { load, save, DEFAULT_GHATS };
