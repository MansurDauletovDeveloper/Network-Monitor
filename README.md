# Network Monitor

Real-time network visualization tool for monitoring servers and their connections.

## Features

- 🖥️ **Real-time Visualization** — Interactive network graph with nodes and connections
- 📊 **Live Metrics** — Ping, CPU, memory for each server
- 🔴 **Status Alerts** — Instant notification when servers go offline
- 🎯 **Demo Mode** — Test without real servers
- 🔌 **WebSocket** — Real-time updates from backend

## Quick Start

### Demo Mode (no server needed)

1. Open `index.html` in browser (use Live Server for best results)
2. Demo mode is enabled by default with simulated servers

### Real Monitoring

#### 1. Install Python dependencies

```bash
pip install websockets asyncio
```

#### 2. Configure servers

Edit `server.py` and update the `SERVERS` list with your VPS IPs:

```python
SERVERS = [
    {
        "id": "main",
        "name": "Main Server",
        "ip": "YOUR_VPS_IP",  # Replace with real IP
        "type": "main"
    },
    # Add more servers...
]
```

#### 3. Start the server

```bash
python server.py
```

#### 4. Configure frontend

1. Open the web interface
2. Click ⚙️ Settings
3. Enter WebSocket URL: `ws://YOUR_SERVER_IP:8765`
4. Disable "Demo Mode"
5. Save

## Architecture

```
┌─────────────────┐     WebSocket      ┌─────────────────┐
│   Web Browser   │◄──────────────────►│  Python Server  │
│   (Frontend)    │    Real-time       │   (Backend)     │
└─────────────────┘                    └────────┬────────┘
                                                │
                                          Ping / SSH
                                                │
                                    ┌───────────┴───────────┐
                                    ▼           ▼           ▼
                               ┌───────┐   ┌───────┐   ┌───────┐
                               │ VPS 1 │   │ VPS 2 │   │ VPS 3 │
                               └───────┘   └───────┘   └───────┘
```

## Files

| File | Description |
|------|-------------|
| `index.html` | Main web interface |
| `style.css` | Styling |
| `app.js` | Frontend application |
| `server.py` | Python WebSocket server |

## Node Types

| Type | Icon | Description |
|------|------|-------------|
| `main` | ⬢ | Main/central server |
| `web` | 🌐 | Web server |
| `database` | 🗄️ | Database server |
| `cache` | ⚡ | Cache (Redis, Memcached) |
| `api` | 🔌 | API Gateway |
| `monitor` | 📊 | Monitoring server |

## Deployment

### On your VPS

1. Clone this repo to your VPS
2. Install: `pip install websockets`
3. Run: `python server.py` (or use systemd for production)
4. Open firewall port: `ufw allow 8765`
5. Access from `ws://YOUR_VPS_IP:8765`

### Production (systemd)

Create `/etc/systemd/system/network-monitor.service`:

```ini
[Unit]
Description=Network Monitor Server
After=network.target

[Service]
User=www-data
WorkingDirectory=/opt/network-monitor
ExecStart=/usr/bin/python3 server.py
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable network-monitor
sudo systemctl start network-monitor
```

## Controls

| Action | Description |
|--------|-------------|
| **Drag** | Pan the canvas |
| **Scroll** | Zoom in/out |
| **Click node** | Select and view details |
| **+/-** | Zoom controls |
| **⊡** | Fit all nodes in view |

## License

MIT
