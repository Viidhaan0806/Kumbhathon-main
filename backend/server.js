// Kumbh Sahayak backend
// REST API for the pilgrim + control-room app, with Socket.IO for realtime
// pushes (live crowd levels, new SOS alerts, broadcasts) to every connected
// client. See README.md in the project root for how to run and deploy this.

const express = require('express');
const cors = require('cors');
const http = require('http');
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

// ---- health check (useful for hosting platforms) ----
app.get('/', (req, res) => res.json({ ok: true, service: 'kumbh-sahayak-backend' }));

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

// ---- pilgrim profiles (optional cross-device sync) ----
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
  socket.on('disconnect', () => console.log('client disconnected:', socket.id));
});

server.listen(PORT, () => {
  console.log(`Kumbh Sahayak backend listening on port ${PORT}`);
});
