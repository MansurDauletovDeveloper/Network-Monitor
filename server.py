#!/usr/bin/env python3
"""
Network Monitor Server
Real-time server monitoring with WebSocket support

Install dependencies:
    pip install websockets asyncio aiohttp paramiko psutil

Usage:
    python server.py

Configuration:
    Edit SERVERS list below to add your VPS servers
"""

import asyncio
import json
import time
import subprocess
import platform
from datetime import datetime
from typing import Dict, List, Set
import websockets
from websockets.server import WebSocketServerProtocol

# Configuration
HOST = "0.0.0.0"
PORT = 8765
PING_INTERVAL = 2  # seconds
UPDATE_INTERVAL = 1  # seconds

# Define your servers here
SERVERS = [
    {
        "id": "main",
        "name": "Main Server",
        "ip": "192.168.1.1",  # Replace with actual IP
        "type": "main",
        "ssh_user": "root",  # Optional: for SSH metrics
        "ssh_port": 22
    },
    {
        "id": "web1",
        "name": "Web Server 1",
        "ip": "192.168.1.10",
        "type": "web"
    },
    {
        "id": "web2",
        "name": "Web Server 2",
        "ip": "192.168.1.11",
        "type": "web"
    },
    {
        "id": "db1",
        "name": "Database Master",
        "ip": "192.168.1.20",
        "type": "database"
    },
    {
        "id": "db2",
        "name": "Database Replica",
        "ip": "192.168.1.21",
        "type": "database"
    },
    {
        "id": "cache",
        "name": "Redis Cache",
        "ip": "192.168.1.30",
        "type": "cache"
    },
    {
        "id": "api",
        "name": "API Gateway",
        "ip": "192.168.1.40",
        "type": "api"
    },
    {
        "id": "monitor",
        "name": "Monitoring",
        "ip": "192.168.1.50",
        "type": "monitor"
    },
]

# Define connections between servers
CONNECTIONS = [
    {"from": "main", "to": "web1"},
    {"from": "main", "to": "web2"},
    {"from": "main", "to": "api"},
    {"from": "web1", "to": "db1"},
    {"from": "web2", "to": "db1"},
    {"from": "db1", "to": "db2"},
    {"from": "api", "to": "cache"},
    {"from": "api", "to": "db1"},
    {"from": "monitor", "to": "main"},
    {"from": "monitor", "to": "db1"},
    {"from": "monitor", "to": "cache"},
]


class NetworkMonitorServer:
    def __init__(self):
        self.clients: Set[WebSocketServerProtocol] = set()
        self.server_status: Dict[str, dict] = {}
        self.running = True
        
        # Initialize server status
        for server in SERVERS:
            self.server_status[server["id"]] = {
                **server,
                "online": False,
                "ping": 0,
                "cpu": 0,
                "memory": 0,
                "uptime": 0,
                "last_check": None,
                "x": 0,
                "y": 0
            }
        
        # Calculate positions
        self._calculate_positions()
    
    def _calculate_positions(self):
        """Calculate node positions in a circular layout"""
        import math
        
        center_x = 400
        center_y = 300
        radius = 200
        
        # Main server in center
        if "main" in self.server_status:
            self.server_status["main"]["x"] = center_x
            self.server_status["main"]["y"] = center_y
        
        # Other servers in a circle
        other_servers = [s for s in SERVERS if s["id"] != "main"]
        for i, server in enumerate(other_servers):
            angle = (2 * math.pi * i) / len(other_servers) - math.pi / 2
            self.server_status[server["id"]]["x"] = center_x + radius * math.cos(angle)
            self.server_status[server["id"]]["y"] = center_y + radius * math.sin(angle)
    
    async def ping_server(self, ip: str) -> tuple:
        """Ping a server and return (online, ping_ms)"""
        try:
            if platform.system().lower() == "windows":
                cmd = ["ping", "-n", "1", "-w", "1000", ip]
            else:
                cmd = ["ping", "-c", "1", "-W", "1", ip]
            
            start = time.time()
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE
            )
            stdout, stderr = await process.communicate()
            elapsed = (time.time() - start) * 1000
            
            if process.returncode == 0:
                # Try to parse actual ping time from output
                output = stdout.decode()
                if "time=" in output:
                    try:
                        time_str = output.split("time=")[1].split()[0]
                        elapsed = float(time_str.replace("ms", ""))
                    except:
                        pass
                return True, int(elapsed)
            else:
                return False, 0
        except Exception as e:
            print(f"Ping error for {ip}: {e}")
            return False, 0
    
    async def get_server_metrics(self, server: dict) -> dict:
        """Get CPU, memory, uptime metrics from a server via SSH"""
        # This is a placeholder - implement SSH-based metrics collection
        # For now, return simulated data
        import random
        
        if self.server_status[server["id"]]["online"]:
            return {
                "cpu": random.uniform(10, 80),
                "memory": random.uniform(20, 70),
                "uptime": random.randint(1, 365)
            }
        return {"cpu": 0, "memory": 0, "uptime": 0}
    
    async def monitor_servers(self):
        """Continuously monitor all servers"""
        while self.running:
            try:
                # Ping all servers concurrently
                tasks = []
                for server in SERVERS:
                    tasks.append(self.check_server(server))
                
                await asyncio.gather(*tasks)
                
                # Broadcast update to all clients
                await self.broadcast_update()
                
                await asyncio.sleep(UPDATE_INTERVAL)
            except Exception as e:
                print(f"Monitor error: {e}")
                await asyncio.sleep(1)
    
    async def check_server(self, server: dict):
        """Check a single server's status"""
        server_id = server["id"]
        
        # Ping the server
        online, ping = await self.ping_server(server["ip"])
        
        # Get metrics
        metrics = await self.get_server_metrics(server)
        
        # Check if status changed
        was_online = self.server_status[server_id]["online"]
        
        # Update status
        self.server_status[server_id].update({
            "online": online,
            "ping": ping,
            "cpu": metrics["cpu"],
            "memory": metrics["memory"],
            "uptime": metrics["uptime"],
            "last_check": datetime.now().isoformat()
        })
        
        # Log status change
        if was_online != online:
            status = "ONLINE" if online else "OFFLINE"
            print(f"[{datetime.now().strftime('%H:%M:%S')}] {server['name']} is now {status}")
            
            # Send immediate status update
            await self.broadcast({
                "type": "status",
                "serverId": server_id,
                "online": online
            })
    
    async def broadcast(self, message: dict):
        """Send a message to all connected clients"""
        if not self.clients:
            return
        
        data = json.dumps(message)
        await asyncio.gather(
            *[client.send(data) for client in self.clients],
            return_exceptions=True
        )
    
    async def broadcast_update(self):
        """Send full update to all clients"""
        servers = list(self.server_status.values())
        
        await self.broadcast({
            "type": "update",
            "servers": servers,
            "connections": CONNECTIONS,
            "timestamp": datetime.now().isoformat()
        })
    
    async def handle_client(self, websocket: WebSocketServerProtocol, path: str):
        """Handle a WebSocket client connection"""
        self.clients.add(websocket)
        client_ip = websocket.remote_address[0]
        print(f"[{datetime.now().strftime('%H:%M:%S')}] Client connected: {client_ip}")
        
        try:
            # Send initial state
            await websocket.send(json.dumps({
                "type": "update",
                "servers": list(self.server_status.values()),
                "connections": CONNECTIONS,
                "timestamp": datetime.now().isoformat()
            }))
            
            # Handle incoming messages
            async for message in websocket:
                try:
                    data = json.loads(message)
                    await self.handle_message(websocket, data)
                except json.JSONDecodeError:
                    print(f"Invalid JSON from {client_ip}")
        except websockets.exceptions.ConnectionClosed:
            pass
        finally:
            self.clients.discard(websocket)
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Client disconnected: {client_ip}")
    
    async def handle_message(self, websocket: WebSocketServerProtocol, data: dict):
        """Handle incoming message from client"""
        msg_type = data.get("type")
        
        if msg_type == "refresh":
            # Force immediate update
            await websocket.send(json.dumps({
                "type": "update",
                "servers": list(self.server_status.values()),
                "connections": CONNECTIONS,
                "timestamp": datetime.now().isoformat()
            }))
        
        elif msg_type == "ping":
            # Ping specific server
            server_id = data.get("serverId")
            if server_id in self.server_status:
                server = next(s for s in SERVERS if s["id"] == server_id)
                await self.check_server(server)
    
    async def run(self):
        """Start the WebSocket server"""
        print(f"""
╔══════════════════════════════════════════════════════╗
║         Network Monitor Server v1.0                  ║
║══════════════════════════════════════════════════════║
║  WebSocket: ws://{HOST}:{PORT}                         
║  Monitoring {len(SERVERS)} servers                           
║  Press Ctrl+C to stop                                ║
╚══════════════════════════════════════════════════════╝
        """)
        
        # Start monitoring task
        monitor_task = asyncio.create_task(self.monitor_servers())
        
        # Start WebSocket server
        async with websockets.serve(self.handle_client, HOST, PORT):
            await asyncio.Future()  # Run forever


def main():
    server = NetworkMonitorServer()
    try:
        asyncio.run(server.run())
    except KeyboardInterrupt:
        print("\nShutting down...")


if __name__ == "__main__":
    main()
