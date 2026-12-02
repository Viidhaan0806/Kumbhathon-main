// Kumbh Sahayak backend
// REST API for the pilgrim + control-room app, with Socket.IO for realtime
// pushes (live crowd levels, new SOS alerts, broadcasts) to every connected
// client. See README.md in the project root for how to run and deploy this.
//
// This server also serves the frontend itself (see the express.static line
// below) — deploy just this one service, and the same URL serves both the
// app and its API. No separate frontend host needed.

const express = require('express');
const cors = require('cors');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const store = require('./store');

const PORT = process.env.PORT || 3000;

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

let data = store.load();

// ---- serve the frontend (the actual app) from this same server ----
// GET / automatically serves frontend/index.html; GET /manifest.json,
// /sw.js, /icons/... are served the same way, straight from that folder.
// If the folder got uploaded nested (frontend/frontend/index.html), use that.
const fs = require('fs');
const FRONTEND_DIR = [
  path.join(__dirname, '..', 'frontend'),
  path.join(__dirname, '..', 'frontend', 'frontend'),
].find(d => fs.existsSync(path.join(d, 'index.html'))) || path.join(__dirname, '..', 'frontend');
app.use(express.static(FRONTEND_DIR));

// ---- health check (useful for hosting platforms / uptime pings) ----
app.get('/api/health', (req, res) => res.json({ ok: true, service: 'kumbh-sahayak-backend' }));

// ---- ghats: live crowd levels ----
app.get('/api/ghats', (req, res) => res.json(data.ghats));

// (optional) manual override endpoint — e.g. wire this up to a real
// people-counting feed later. Protect this with real auth before production use.
app.post('/api/ghats/:id', (req, res) => {
  const g = data.ghats.find((x) => x.id === req.params.id);
  if (!g) return res.status(404).json({ error: 'not found' });
  if (typeof req.body.level === 'number') {
    g.level = Math.max(0, Math.min(100, req.body.level));
    store.save(data);
    io.emit('ghats:update', data.ghats);
  }
  res.json(g);
});

// ---- SOS queue ----
app.get('/api/sos', (req, res) => res.json(data.sos));

app.post('/api/sos', (req, res) => {
  const item = {
    id: req.body.id || ('SOS-' + uuidv4().slice(0, 8)),
    time: req.body.time || new Date().toLocaleTimeString(),
    coords: req.body.coords || null,
    createdAt: Date.now(),
  };
  data.sos.unshift(item);
  store.save(data);
  io.emit('sos:new', item);
  res.status(201).json(item);
});

app.post('/api/sos/:id/ack', (req, res) => {
  const before = data.sos.length;
  data.sos = data.sos.filter((s) => s.id !== req.params.id);
  store.save(data);
  if (data.sos.length !== before) io.emit('sos:ack', req.params.id);
  res.json({ ok: true });
});

// ---- broadcast alerts ----
app.get('/api/alerts', (req, res) => res.json(data.alerts));

app.post('/api/alerts', (req, res) => {
  const { ic, bg, c, t: text, d, time } = req.body;
  if (!text) return res.status(400).json({ error: 'message text required' });
  const item = { ic: ic || 'ℹ️', bg: bg || '#1F6F7833', c: c || '#1F6F78', t: text, d: d || '', time: time || 'now' };
  data.alerts.unshift(item);
  data.alerts = data.alerts.slice(0, 50); // keep the feed bounded
  store.save(data);
  io.emit('alert:new', item);
  res.status(201).json(item);
});

// ---- shared safety lists (groups) ----
// A group is created by one pilgrim (the "creator") and identified by a
// short shareable id. Anyone with the join link can add themselves as a
// member with a name + safety permissions. Every member of a group's
// Socket.IO room gets the member list pushed to them live.
function shortId() {
  return uuidv4().replace(/-/g, '').slice(0, 8);
}

// A short numeric code (e.g. "482917") that maps to the same group id —
// for anyone who'd rather type 6 digits than deal with sharing/opening a
// link (easiest for elderly members on a basic phone, or when reading a
// code aloud over a crowded, noisy phone line). Collisions are checked
// against existing groups since the space is small (10^6).
function shortCode() {
  let code;
  do { code = String(Math.floor(100000 + Math.random() * 900000)); }
  while (Object.values(data.groups).some((g) => g.joinCode === code));
  return code;
}

app.post('/api/groups', (req, res) => {
  const { creatorName, phone, entry, group, lang, lat, lng, hasLocation, hasNotif, meetingPoint, checkinFreq } = req.body;
  if (!creatorName) return res.status(400).json({ error: 'creatorName required' });
  const id = shortId();
  const creator = {
    id: uuidv4().slice(0, 8),
    name: creatorName,
    phone: phone || null,
    isCreator: true,
    hasLocation: !!hasLocation,
    hasNotif: !!hasNotif,
    lat: lat ?? null,
    lng: lng ?? null,
    joinedAt: Date.now(),
    lastSeen: Date.now(),
  };
  const groupObj = {
    id, entry: entry || null, group: group || null, lang: lang || 'en', createdAt: Date.now(),
    members: [creator], joinCode: shortCode(),
    meetingPoint: meetingPoint || null, checkinFreq: checkinFreq || null,
  };
  data.groups[id] = groupObj;
  store.save(data);
  res.status(201).json(groupObj);
});

app.get('/api/groups/:id', (req, res) => {
  const g = data.groups[req.params.id];
  if (!g) return res.status(404).json({ error: 'not found' });
  res.json(g);
});

// Resolve a 6-digit join code to its group, the same shape as /api/groups/:id
// — the frontend can treat "joined by code" and "joined by link" identically
// once it has the real group id back.
app.get('/api/groups/by-code/:code', (req, res) => {
  const g = Object.values(data.groups).find((x) => x.joinCode === req.params.code);
  if (!g) return res.status(404).json({ error: 'not found' });
  res.json(g);
});

// Lightweight "I'm OK" check-in — distinct from SOS: it just timestamps that
// a member is fine, pushed to the rest of their group, no siren, no queue.
app.post('/api/groups/:id/checkin', (req, res) => {
  const g = data.groups[req.params.id];
  if (!g) return res.status(404).json({ error: 'not found' });
  const { memberId } = req.body;
  const member = g.members.find((m) => m.id === memberId);
  if (member) member.lastSeen = Date.now();
  store.save(data);
  io.to('group:' + g.id).emit('group:checkin', { memberId, name: member ? member.name : null, at: Date.now() });
  res.json({ ok: true });
});

app.post('/api/groups/:id/members', (req, res) => {
  const g = data.groups[req.params.id];
  if (!g) return res.status(404).json({ error: 'not found' });
  const { name, phone, lat, lng, hasLocation, hasNotif } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const member = {
    id: uuidv4().slice(0, 8),
    name,
    phone: phone || null,
    isCreator: false,
    hasLocation: !!hasLocation,
    hasNotif: !!hasNotif,
    lat: lat ?? null,
    lng: lng ?? null,
    joinedAt: Date.now(),
    lastSeen: Date.now(),
  };
  g.members.push(member);
  store.save(data);
  io.to('group:' + g.id).emit('group:update', g.members);
  res.status(201).json(g);
});
app.get('/api/profile/:deviceId', (req, res) => {
  const p = data.profiles[req.params.deviceId];
  if (!p) return res.status(404).json({ error: 'not found' });
  res.json(p);
});

app.post('/api/profile/:deviceId', (req, res) => {
  data.profiles[req.params.deviceId] = req.body;
  store.save(data);
  res.json({ ok: true });
});

// ---- realtime: simulate gentle live drift server-side ----
// This is the ONE place that should be replaced with real crowd-sensing
// input (CCTV people-counting, telecom density, or crowdsourced check-ins).
// Everything downstream (frontend, control room) already treats this as the
// live source of truth, so swapping simulation for a real feed is a
// one-file change, right here.
setInterval(() => {
  data.ghats.forEach((g) => {
    const drift = (Math.random() - 0.48) * 6;
    g.level = Math.min(99, Math.max(8, g.level + drift));
  });
  store.save(data);
  io.emit('ghats:update', data.ghats);
}, 8000);

io.on('connection', (socket) => {
  console.log('client connected:', socket.id);
  socket.on('group:join', (groupId) => {
    if (typeof groupId === 'string') socket.join('group:' + groupId);
  });
  socket.on('disconnect', () => console.log('client disconnected:', socket.id));
});

server.listen(PORT, () => {
  console.log(`Kumbh Sahayak backend listening on port ${PORT}`);
});
