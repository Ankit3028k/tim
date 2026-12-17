const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname);
  const requested = urlPath === '/' ? '/index.html' : urlPath;

  // Resolve inside PUBLIC_DIR only (prevent path traversal)
  const filePath = path.resolve(PUBLIC_DIR, '.' + requested);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }

  const serveFile = (p, fallback) => {
    fs.readFile(p, (err, data) => {
      if (err) {
        if (fallback) return serveFile(fallback, null);
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
      const type = MIME_TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type });
      res.end(data);
    });
  };

  // Allow extensionless URLs like /admin -> /admin.html
  let htmlFallback = null;
  if (!path.extname(filePath)) {
    const fallbackPath = path.resolve(PUBLIC_DIR, '.' + requested + '.html');
    if (fallbackPath.startsWith(PUBLIC_DIR + path.sep)) {
      htmlFallback = fallbackPath;
    }
  }

  serveFile(filePath, htmlFallback);
});

const io = new Server(server);

let lastIframe = null; // { html, time }

io.on('connection', (socket) => {
  console.log('client connected:', socket.id);

  // Send current iframe to newly connected clients (e.g. index opened after admin sent)
  if (lastIframe) {
    socket.emit('display:iframe', lastIframe);
  }

  socket.on('chat:message', (payload) => {
    const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
    if (!text) return;
    const name = typeof payload?.name === 'string' && payload.name.trim() ? payload.name.trim().slice(0, 40) : 'Guest';
    const message = {
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      name,
      text: text.slice(0, 1000),
      time: new Date().toISOString(),
    };
    io.emit('chat:message', message);
  });

  // Admin sends iframe/embed HTML to be displayed on index page
  socket.on('admin:iframe', (payload) => {
    const html = typeof payload?.html === 'string' ? payload.html.trim() : '';
    if (!html) return;
    // Basic guard: only allow iframe/embed content
    if (!/<\s*(iframe|embed|video|object)\b/i.test(html)) return;
    lastIframe = { html: html.slice(0, 10000), time: new Date().toISOString() };
    io.emit('display:iframe', lastIframe);
  });

  socket.on('admin:clear', () => {
    lastIframe = null;
    io.emit('display:clear');
  });

  socket.on('disconnect', () => {
    console.log('client disconnected:', socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
