const express = require('express');
const multer = require('multer');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const QRCode = require('qrcode');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;

// ─── Cloudinary setup ───────────────────────────────────────────────────────
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key:    process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const nameWithoutExt = originalName.replace(/\.[^/.]+$/, '');
    return {
      folder: 'filedrop',
      public_id: `${Date.now()}_${nameWithoutExt.replace(/[^a-zA-Z0-9_\-]/g, '_')}`,
      resource_type: 'auto',      // handles video, audio, pdf, etc
      use_filename: true,
      unique_filename: true,
    };
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB (Cloudinary free tier)
});

// ─── In-memory file list (lost on restart, but Cloudinary keeps the files) ──
let fileList = [];

// Load existing files from Cloudinary on startup
async function loadFromCloudinary() {
  try {
    const result = await cloudinary.api.resources({
      type: 'upload',
      prefix: 'filedrop/',
      max_results: 100,
      resource_type: 'auto'
    });
    fileList = result.resources.map(r => ({
      id: r.public_id,
      name: r.original_filename ? `${r.original_filename}.${r.format}` : path.basename(r.public_id),
      size: r.bytes,
      date: r.created_at,
      url: r.secure_url,
      format: r.format,
      resource_type: r.resource_type,
    })).sort((a, b) => new Date(b.date) - new Date(a.date));
    console.log(`✓ Loaded ${fileList.length} files from Cloudinary`);
  } catch (e) {
    console.error('Could not load from Cloudinary:', e.message);
  }
}

// ─── Broadcast to all WS clients ────────────────────────────────────────────
function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(c => { if (c.readyState === WebSocket.OPEN) c.send(msg); });
}

// ─── Routes ─────────────────────────────────────────────────────────────────
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.get('/api/files', (req, res) => res.json(fileList));

app.get('/api/info', (req, res) => {
  const host = req.get('host');
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  res.json({ url: `${proto}://${host}` });
});

app.get('/api/qr', async (req, res) => {
  const host = req.get('host');
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  const url = `${proto}://${host}`;
  try {
    const qr = await QRCode.toDataURL(url, {
      width: 220, margin: 1,
      color: { dark: '#0a4a6e', light: '#e8f6ff' }
    });
    res.json({ qr, url });
  } catch (e) {
    res.status(500).json({ error: 'QR generation failed' });
  }
});

app.post('/api/upload', upload.array('files'), (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: 'No files' });

  const uploaded = req.files.map(f => {
    const ext = f.originalname.split('.').pop();
    const originalName = Buffer.from(f.originalname, 'latin1').toString('utf8');
    const entry = {
      id: f.filename,
      name: originalName,
      size: f.size,
      date: new Date().toISOString(),
      url: f.path,       // Cloudinary secure URL
      format: ext,
      resource_type: f.resource_type || 'auto',
    };
    fileList.unshift(entry);
    return entry;
  });

  broadcast({ type: 'files_updated', files: uploaded });
  res.json({ success: true, files: uploaded });
});

app.delete('/api/files/:id', async (req, res) => {
  const id = decodeURIComponent(req.params.id);
  const file = fileList.find(f => f.id === id);
  if (!file) return res.status(404).json({ error: 'Not found' });

  try {
    await cloudinary.uploader.destroy(id, { resource_type: file.resource_type || 'raw', invalidate: true });
  } catch (e) {
    // Try all resource types if first fails
    try { await cloudinary.uploader.destroy(id, { resource_type: 'image' }); } catch {}
  }

  fileList = fileList.filter(f => f.id !== id);
  broadcast({ type: 'file_deleted', id });
  res.json({ success: true });
});

app.use(express.static(path.join(__dirname, 'public')));

// ─── WebSocket ───────────────────────────────────────────────────────────────
wss.on('connection', ws => {
  ws.send(JSON.stringify({ type: 'init', files: fileList }));
});

// ─── Start ───────────────────────────────────────────────────────────────────
server.listen(PORT, async () => {
  console.log(`\n🌊 FileDrop running on port ${PORT}`);
  await loadFromCloudinary();
});
