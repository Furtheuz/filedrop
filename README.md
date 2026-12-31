# FileDrop — Local File Transfer

Aplikasi kirim-terima file antar perangkat di jaringan WiFi lokal, dengan UI Frutiger Aero.

## Cara Pakai

### 1. Install & Jalankan

```bash
npm install
node server.js
```

### 2. Akses

- **Laptop**: buka `http://localhost:3000`
- **HP**: scan QR code atau buka `http://[IP-LAPTOP]:3000`

> Pastikan HP dan laptop terhubung ke WiFi yang sama!

### 3. Fitur

- **Upload**: drag & drop atau klik Pilih File
- **Download**: klik tombol ⬇️ di samping file
- **Hapus**: klik tombol 🗑️
- **QR Code**: klik "Scan dari HP" untuk akses mudah dari HP
- **Real-time**: semua perangkat ter-update otomatis (WebSocket)
- **Multi-file**: bisa upload banyak file sekaligus

### Struktur

```
filedrop/
├── server.js        # Server Express + WebSocket
├── public/
│   └── index.html   # UI Frutiger Aero
├── uploads/         # File yang diupload disimpan di sini
└── package.json
```
