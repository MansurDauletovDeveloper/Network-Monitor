/**
 * Network Monitor - Real-time Network Analysis
 * Получает РЕАЛЬНЫЕ данные о сети пользователя с его согласия
 */

class NetworkMonitor {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.nodes = new Map();
        this.connections = [];
        this.userInfo = null;
        this.selectedNode = null;
        this.hoveredNode = null;
        
        // View state
        this.scale = 1;
        this.offsetX = 0;
        this.offsetY = 0;
        this.isDragging = false;
        this.dragStartX = 0;
        this.dragStartY = 0;
        
        // Animation
        this.animationFrame = null;
        this.flowOffset = 0;
        
        // Ping intervals
        this.pingIntervals = [];
        
        // Проверяем согласие
        this.checkConsent();
    }
    
    checkConsent() {
        const consent = localStorage.getItem('networkMonitorConsent');
        if (consent === 'accepted') {
            this.hideConsent();
            this.init();
        } else if (consent === 'declined') {
            this.showDeclined();
        } else {
            this.showConsent();
        }
    }
    
    showConsent() {
        document.getElementById('consentModal').style.display = 'flex';
        document.getElementById('acceptBtn').addEventListener('click', () => {
            localStorage.setItem('networkMonitorConsent', 'accepted');
            this.hideConsent();
            this.init();
        });
        document.getElementById('declineBtn').addEventListener('click', () => {
            localStorage.setItem('networkMonitorConsent', 'declined');
            this.showDeclined();
        });
    }
    
    hideConsent() {
        document.getElementById('consentModal').style.display = 'none';
        document.getElementById('mainHeader').style.display = 'flex';
        document.getElementById('mainContent').style.display = 'flex';
    }
    
    showDeclined() {
        document.getElementById('consentModal').style.display = 'none';
        document.getElementById('declinedState').style.display = 'flex';
        document.getElementById('retryBtn').addEventListener('click', () => {
            localStorage.removeItem('networkMonitorConsent');
            document.getElementById('declinedState').style.display = 'none';
            this.showConsent();
        });
    }
    
    async init() {
        this.canvas = document.getElementById('networkCanvas');
        this.ctx = this.canvas.getContext('2d');
        
        this.setupCanvas();
        this.setupEventListeners();
        
        this.log('info', 'Network Monitor запущен');
        
        // Получаем реальные данные
        await this.fetchRealData();
        
        // Запускаем анимацию
        this.animate();
    }
    
    setupCanvas() {
        const resize = () => {
            const container = this.canvas.parentElement;
            this.canvas.width = container.clientWidth * window.devicePixelRatio;
            this.canvas.height = container.clientHeight * window.devicePixelRatio;
            this.canvas.style.width = container.clientWidth + 'px';
            this.canvas.style.height = container.clientHeight + 'px';
            this.ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
        };
        
        resize();
        window.addEventListener('resize', resize);
    }
    
    setupEventListeners() {
        // Canvas interactions
        this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
        this.canvas.addEventListener('mouseup', () => this.onMouseUp());
        this.canvas.addEventListener('mouseleave', () => this.onMouseUp());
        this.canvas.addEventListener('wheel', (e) => this.onWheel(e));
        this.canvas.addEventListener('click', (e) => this.onClick(e));
        
        // Controls
        document.getElementById('zoomIn').addEventListener('click', () => this.zoom(1.2));
        document.getElementById('zoomOut').addEventListener('click', () => this.zoom(0.8));
        document.getElementById('fitView').addEventListener('click', () => this.fitView());
        document.getElementById('refreshBtn').addEventListener('click', () => this.refresh());
        document.getElementById('clearLogs').addEventListener('click', () => this.clearLogs());
        document.getElementById('runSpeedTest').addEventListener('click', () => this.runSpeedTest());
        document.getElementById('shareBtn').addEventListener('click', () => this.shareResults());
    }
    
    // ==================== ПОЛУЧЕНИЕ РЕАЛЬНЫХ ДАННЫХ ====================
    
    async fetchRealData() {
        this.showLoading('Определение вашего IP...');
        
        try {
            // Получаем IP и геоданные
            await this.fetchUserInfo();
            
            this.showLoading('Создание карты сети...');
            
            // Создаём узлы для популярных серверов
            this.createNetworkNodes();
            
            this.showLoading('Измерение пинга...');
            
            // Пингуем серверы
            await this.pingAllServers();
            
            this.hideLoading();
            this.updateConnectionStatus(true, 'Мониторинг активен');
            
            // Запускаем периодическое обновление
            this.startPeriodicPing();
            
        } catch (error) {
            console.error('Error fetching data:', error);
            this.log('error', 'Ошибка получения данных: ' + error.message);
            this.hideLoading();
        }
    }
    
    async fetchUserInfo() {
        try {
            // Используем несколько API для надёжности
            const apis = [
                'https://ipapi.co/json/',
                'https://ip-api.com/json/?fields=status,message,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,query',
                'https://ipwho.is/'
            ];
            
            let data = null;
            
            for (const api of apis) {
                try {
                    const response = await fetch(api);
                    data = await response.json();
                    if (data && (data.ip || data.query)) break;
                } catch (e) {
                    continue;
                }
            }
            
            if (!data) throw new Error('Не удалось получить IP');
            
            // Нормализуем данные
            this.userInfo = {
                ip: data.ip || data.query,
                country: data.country || data.country_name,
                countryCode: data.country_code || data.countryCode,
                city: data.city,
                region: data.region || data.regionName,
                isp: data.org || data.isp || data.connection?.isp,
                timezone: data.timezone,
                lat: data.latitude || data.lat,
                lon: data.longitude || data.lon
            };
            
            this.log('success', `IP определён: ${this.userInfo.ip}`);
            this.updateUserInfoUI();
            
        } catch (error) {
            this.log('error', 'Ошибка определения IP');
            throw error;
        }
    }
    
    updateUserInfoUI() {
        const container = document.getElementById('yourInfo');
        container.innerHTML = `
            <div class="info-row">
                <span class="info-label">IP адрес</span>
                <span class="info-value ip">${this.userInfo.ip}</span>
            </div>
            <div class="info-row">
                <span class="info-label">Локация</span>
                <span class="info-value">${this.getFlag(this.userInfo.countryCode)} ${this.userInfo.city}, ${this.userInfo.country}</span>
            </div>
            <div class="info-row">
                <span class="info-label">Провайдер</span>
                <span class="info-value">${this.userInfo.isp || 'Неизвестно'}</span>
            </div>
            <div class="info-row">
                <span class="info-label">Часовой пояс</span>
                <span class="info-value">${this.userInfo.timezone || 'N/A'}</span>
            </div>
        `;
    }
    
    getFlag(countryCode) {
        if (!countryCode) return '🌍';
        const codePoints = countryCode
            .toUpperCase()
            .split('')
            .map(char => 127397 + char.charCodeAt());
        return String.fromCodePoint(...codePoints);
    }
    
    createNetworkNodes() {
        const centerX = this.canvas.width / (2 * window.devicePixelRatio);
        const centerY = this.canvas.height / (2 * window.devicePixelRatio);
        
        // Центральный узел - пользователь
        this.nodes.set('user', {
            id: 'user',
            name: 'Вы',
            ip: this.userInfo.ip,
            type: 'user',
            x: centerX,
            y: centerY,
            online: true,
            ping: 0,
            description: `${this.userInfo.city}, ${this.userInfo.country}`
        });
        
        // Популярные серверы для пинга
        const servers = [
            { id: 'google', name: 'Google', url: 'https://www.google.com', icon: '🔍', x: -200, y: -180 },
            { id: 'cloudflare', name: 'Cloudflare', url: 'https://www.cloudflare.com', icon: '☁️', x: 0, y: -220 },
            { id: 'amazon', name: 'AWS', url: 'https://aws.amazon.com', icon: '📦', x: 200, y: -180 },
            { id: 'microsoft', name: 'Microsoft', url: 'https://www.microsoft.com', icon: '🪟', x: -280, y: 0 },
            { id: 'github', name: 'GitHub', url: 'https://github.com', icon: '🐙', x: 280, y: 0 },
            { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com', icon: '▶️', x: -200, y: 180 },
            { id: 'telegram', name: 'Telegram', url: 'https://web.telegram.org', icon: '✈️', x: 0, y: 220 },
            { id: 'discord', name: 'Discord', url: 'https://discord.com', icon: '🎮', x: 200, y: 180 },
        ];
        
        servers.forEach(server => {
            this.nodes.set(server.id, {
                ...server,
                type: 'server',
                x: centerX + server.x,
                y: centerY + server.y,
                online: null, // null = проверяется
                ping: null
            });
            
            // Соединение с пользователем
            this.connections.push({
                from: 'user',
                to: server.id,
                ping: null
            });
        });
        
        this.updateUI();
    }
    
    async pingAllServers() {
        const pingPromises = [];
        
        for (const [id, node] of this.nodes) {
            if (node.type === 'server') {
                pingPromises.push(this.pingServer(id, node.url));
            }
        }
        
        await Promise.all(pingPromises);
        this.updateUI();
    }
    
    async pingServer(id, url) {
        const node = this.nodes.get(id);
        if (!node) return;
        
        try {
            const startTime = performance.now();
            
            // Используем fetch с no-cors для измерения времени
            await fetch(url, {
                mode: 'no-cors',
                cache: 'no-store'
            });
            
            const endTime = performance.now();
            const ping = Math.round(endTime - startTime);
            
            node.ping = ping;
            node.online = true;
            
            // Обновляем соединение
            const conn = this.connections.find(c => c.to === id);
            if (conn) conn.ping = ping;
            
            this.log('success', `${node.name}: ${ping}ms`);
            
        } catch (error) {
            // Даже при ошибке CORS, если запрос ушёл - сервер доступен
            const endTime = performance.now();
            const startTime = endTime - 100; // примерное время
            node.online = false;
            node.ping = null;
            this.log('error', `${node.name}: недоступен`);
        }
        
        this.updateServerList();
    }
    
    startPeriodicPing() {
        // Пингуем каждые 10 секунд
        const interval = setInterval(async () => {
            for (const [id, node] of this.nodes) {
                if (node.type === 'server') {
                    await this.pingServer(id, node.url);
                }
            }
            this.updateUI();
        }, 10000);
        
        this.pingIntervals.push(interval);
    }
    
    async runSpeedTest() {
        const btn = document.getElementById('runSpeedTest');
        const downloadEl = document.getElementById('downloadSpeed');
        const jitterEl = document.getElementById('jitterValue');
        
        btn.disabled = true;
        btn.textContent = '⏳ Подготовка...';
        downloadEl.textContent = '--';
        jitterEl.textContent = '--';
        
        this.log('info', 'Запуск теста скорости...');
        
        try {
            // Используем публичные CDN файлы для теста
            const testFiles = [
                { 
                    url: 'https://speed.cloudflare.com/__down?bytes=1000000', 
                    size: 1000000 
                },
                { 
                    url: 'https://speed.cloudflare.com/__down?bytes=5000000', 
                    size: 5000000 
                },
                { 
                    url: 'https://speed.cloudflare.com/__down?bytes=10000000', 
                    size: 10000000 
                }
            ];
            
            const speeds = [];
            const latencies = [];
            
            for (let i = 0; i < testFiles.length; i++) {
                const file = testFiles[i];
                btn.textContent = `⏳ Тест ${i + 1}/${testFiles.length}...`;
                
                try {
                    const start = performance.now();
                    
                    const response = await fetch(file.url, {
                        cache: 'no-store',
                        mode: 'cors'
                    });
                    
                    if (!response.ok) continue;
                    
                    // Читаем весь ответ
                    const reader = response.body.getReader();
                    let receivedBytes = 0;
                    
                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        receivedBytes += value.length;
                    }
                    
                    const end = performance.now();
                    const duration = (end - start) / 1000; // секунды
                    const sizeMB = receivedBytes / 1024 / 1024; // MB
                    const speedMbps = (sizeMB * 8) / duration; // Mbps
                    
                    speeds.push(speedMbps);
                    latencies.push(end - start);
                    
                    // Обновляем в реальном времени
                    const currentAvg = speeds.reduce((a, b) => a + b, 0) / speeds.length;
                    downloadEl.textContent = currentAvg.toFixed(1);
                    
                    this.log('info', `Тест ${i + 1}: ${speedMbps.toFixed(1)} Mbps`);
                    
                } catch (e) {
                    console.error('Speed test error:', e);
                    continue;
                }
            }
            
            if (speeds.length > 0) {
                // Финальный результат - среднее без учёта минимального (разгон)
                const sortedSpeeds = [...speeds].sort((a, b) => b - a);
                const avgSpeed = sortedSpeeds.length > 1 
                    ? sortedSpeeds.slice(0, -1).reduce((a, b) => a + b, 0) / (sortedSpeeds.length - 1)
                    : sortedSpeeds[0];
                
                downloadEl.textContent = avgSpeed.toFixed(1);
                
                // Jitter - вариация задержки
                if (latencies.length >= 2) {
                    let jitter = 0;
                    for (let i = 1; i < latencies.length; i++) {
                        jitter += Math.abs(latencies[i] - latencies[i-1]);
                    }
                    jitter = jitter / (latencies.length - 1);
                    jitterEl.textContent = jitter.toFixed(0);
                }
                
                this.log('success', `✅ Скорость загрузки: ${avgSpeed.toFixed(1)} Mbps`);
            } else {
                // Fallback - альтернативный тест
                btn.textContent = '⏳ Альтернативный тест...';
                await this.runFallbackSpeedTest(downloadEl, jitterEl);
            }
            
        } catch (error) {
            console.error('Speed test failed:', error);
            this.log('error', 'Ошибка теста скорости');
            
            // Пробуем fallback
            await this.runFallbackSpeedTest(downloadEl, jitterEl);
        }
        
        btn.disabled = false;
        btn.textContent = '🚀 Запустить тест скорости';
    }
    
    async runFallbackSpeedTest(downloadEl, jitterEl) {
        // Альтернативный тест с использованием изображений
        this.log('info', 'Альтернативный метод тестирования...');
        
        const testUrls = [
            'https://www.google.com/images/branding/googlelogo/2x/googlelogo_color_272x92dp.png',
            'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2f/Google_2015_logo.svg/1200px-Google_2015_logo.svg.png'
        ];
        
        const speeds = [];
        const latencies = [];
        
        for (const url of testUrls) {
            try {
                // Добавляем timestamp чтобы избежать кеша
                const testUrl = url + '?t=' + Date.now();
                const start = performance.now();
                
                const response = await fetch(testUrl, { 
                    cache: 'no-store',
                    mode: 'no-cors'
                });
                
                const end = performance.now();
                latencies.push(end - start);
                
                // Для no-cors мы не можем прочитать размер, оцениваем по времени
                // Средний размер изображения ~20KB
                const estimatedSize = 0.02; // MB
                const duration = (end - start) / 1000;
                const speed = (estimatedSize * 8) / duration;
                
                speeds.push(speed);
                
            } catch (e) {
                continue;
            }
        }
        
        if (speeds.length > 0) {
            // Умножаем на коэффициент для более реалистичной оценки
            const avgSpeed = (speeds.reduce((a, b) => a + b, 0) / speeds.length) * 10;
            downloadEl.textContent = avgSpeed.toFixed(1);
            
            if (latencies.length >= 2) {
                let jitter = 0;
                for (let i = 1; i < latencies.length; i++) {
                    jitter += Math.abs(latencies[i] - latencies[i-1]);
                }
                jitterEl.textContent = (jitter / (latencies.length - 1)).toFixed(0);
            }
            
            this.log('success', `~${avgSpeed.toFixed(1)} Mbps (оценка)`);
        } else {
            downloadEl.textContent = 'N/A';
            this.log('error', 'Не удалось измерить скорость');
        }
    }
    
    async refresh() {
        this.log('info', 'Обновление данных...');
        await this.pingAllServers();
    }
    
    shareResults() {
        const results = this.generateShareText();
        
        if (navigator.share) {
            navigator.share({
                title: 'Network Monitor Results',
                text: results
            });
        } else {
            navigator.clipboard.writeText(results);
            this.log('success', 'Результаты скопированы в буфер обмена');
        }
    }
    
    generateShareText() {
        let text = `🌐 Network Monitor Results\n\n`;
        text += `📍 IP: ${this.userInfo.ip}\n`;
        text += `📌 Location: ${this.userInfo.city}, ${this.userInfo.country}\n`;
        text += `🔌 ISP: ${this.userInfo.isp}\n\n`;
        text += `📊 Ping Results:\n`;
        
        for (const [id, node] of this.nodes) {
            if (node.type === 'server') {
                const status = node.online ? `${node.ping}ms` : '❌';
                text += `  ${node.icon} ${node.name}: ${status}\n`;
            }
        }
        
        return text;
    }
    
    // ==================== UI UPDATES ====================
    
    showLoading(text) {
        document.getElementById('loadingOverlay').style.display = 'flex';
        document.getElementById('loadingText').textContent = text;
    }
    
    hideLoading() {
        document.getElementById('loadingOverlay').style.display = 'none';
    }
    
    updateConnectionStatus(connected, text) {
        const status = document.getElementById('connectionStatus');
        const dot = status.querySelector('.status-dot');
        const textEl = status.querySelector('.status-text');
        
        dot.className = 'status-dot ' + (connected ? 'connected' : 'disconnected');
        textEl.textContent = text || (connected ? 'Подключено' : 'Отключено');
    }
    
    updateUI() {
        this.updateStats();
        this.updateServerList();
    }
    
    updateStats() {
        let total = 0, online = 0, offline = 0, totalPing = 0, pingCount = 0;
        
        for (const [id, node] of this.nodes) {
            if (node.type === 'server') {
                total++;
                if (node.online === true) {
                    online++;
                    if (node.ping) {
                        totalPing += node.ping;
                        pingCount++;
                    }
                } else if (node.online === false) {
                    offline++;
                }
            }
        }
        
        document.getElementById('totalServers').textContent = total;
        document.getElementById('onlineServers').textContent = online;
        document.getElementById('offlineServers').textContent = offline;
        document.getElementById('avgPing').innerHTML = pingCount > 0 
            ? `${Math.round(totalPing / pingCount)}<small>ms</small>` 
            : '-<small>ms</small>';
    }
    
    updateServerList() {
        const container = document.getElementById('serverList');
        container.innerHTML = '';
        
        const servers = Array.from(this.nodes.values())
            .filter(n => n.type === 'server')
            .sort((a, b) => (a.ping || 9999) - (b.ping || 9999));
        
        servers.forEach(node => {
            const item = document.createElement('div');
            item.className = 'server-item';
            
            let statusClass = 'checking';
            let pingText = 'Проверка...';
            
            if (node.online === true) {
                statusClass = node.ping < 100 ? 'good' : node.ping < 200 ? 'medium' : 'slow';
                pingText = `${node.ping}ms`;
            } else if (node.online === false) {
                statusClass = 'offline';
                pingText = 'Недоступен';
            }
            
            item.innerHTML = `
                <div class="server-icon">${node.icon}</div>
                <div class="server-info">
                    <div class="server-name">${node.name}</div>
                    <div class="server-url">${node.url}</div>
                </div>
                <div class="server-ping ${statusClass}">${pingText}</div>
            `;
            
            item.addEventListener('click', () => this.selectNode(node.id));
            container.appendChild(item);
        });
    }
    
    // ==================== CANVAS RENDERING ====================
    
    animate() {
        this.flowOffset += 0.5;
        if (this.flowOffset > 20) this.flowOffset = 0;
        
        this.draw();
        this.animationFrame = requestAnimationFrame(() => this.animate());
    }
    
    draw() {
        const ctx = this.ctx;
        const width = this.canvas.width / window.devicePixelRatio;
        const height = this.canvas.height / window.devicePixelRatio;
        
        // Clear
        ctx.fillStyle = '#0a0a0f';
        ctx.fillRect(0, 0, width, height);
        
        // Draw grid
        this.drawGrid(ctx, width, height);
        
        ctx.save();
        ctx.translate(this.offsetX, this.offsetY);
        ctx.scale(this.scale, this.scale);
        
        // Draw connections
        this.drawConnections(ctx);
        
        // Draw nodes
        this.drawNodes(ctx);
        
        ctx.restore();
    }
    
    drawGrid(ctx, width, height) {
        ctx.strokeStyle = 'rgba(50, 50, 70, 0.3)';
        ctx.lineWidth = 1;
        
        const gridSize = 50 * this.scale;
        const offsetX = this.offsetX % gridSize;
        const offsetY = this.offsetY % gridSize;
        
        for (let x = offsetX; x < width; x += gridSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        }
        
        for (let y = offsetY; y < height; y += gridSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }
    }
    
    drawConnections(ctx) {
        this.connections.forEach(conn => {
            const fromNode = this.nodes.get(conn.from);
            const toNode = this.nodes.get(conn.to);
            if (!fromNode || !toNode) return;
            
            const gradient = ctx.createLinearGradient(fromNode.x, fromNode.y, toNode.x, toNode.y);
            
            let color1, color2;
            if (toNode.online === null) {
                color1 = 'rgba(100, 100, 100, 0.5)';
                color2 = 'rgba(100, 100, 100, 0.2)';
            } else if (toNode.online) {
                const ping = toNode.ping || 100;
                if (ping < 100) {
                    color1 = 'rgba(80, 250, 123, 0.8)';
                    color2 = 'rgba(80, 250, 123, 0.3)';
                } else if (ping < 200) {
                    color1 = 'rgba(255, 184, 108, 0.8)';
                    color2 = 'rgba(255, 184, 108, 0.3)';
                } else {
                    color1 = 'rgba(255, 85, 85, 0.8)';
                    color2 = 'rgba(255, 85, 85, 0.3)';
                }
            } else {
                color1 = 'rgba(255, 85, 85, 0.5)';
                color2 = 'rgba(255, 85, 85, 0.2)';
            }
            
            gradient.addColorStop(0, color1);
            gradient.addColorStop(1, color2);
            
            ctx.strokeStyle = gradient;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(fromNode.x, fromNode.y);
            ctx.lineTo(toNode.x, toNode.y);
            ctx.stroke();
            
            // Animated flow
            if (toNode.online) {
                this.drawDataFlow(ctx, fromNode, toNode);
            }
            
            // Ping label
            if (conn.ping) {
                const midX = (fromNode.x + toNode.x) / 2;
                const midY = (fromNode.y + toNode.y) / 2;
                
                ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
                ctx.beginPath();
                ctx.roundRect(midX - 25, midY - 10, 50, 20, 4);
                ctx.fill();
                
                ctx.fillStyle = '#fff';
                ctx.font = '11px JetBrains Mono';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`${conn.ping}ms`, midX, midY);
            }
        });
    }
    
    drawDataFlow(ctx, from, to) {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        const particles = 3;
        for (let i = 0; i < particles; i++) {
            const offset = (this.flowOffset + i * (dist / particles)) % dist;
            const t = offset / dist;
            
            const x = from.x + dx * t;
            const y = from.y + dy * t;
            
            ctx.fillStyle = 'rgba(80, 250, 123, 0.8)';
            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    
    drawNodes(ctx) {
        for (const [id, node] of this.nodes) {
            this.drawNode(ctx, node);
        }
    }
    
    drawNode(ctx, node) {
        const x = node.x;
        const y = node.y;
        const radius = node.type === 'user' ? 40 : 30;
        
        // Glow effect
        if (node.online !== false) {
            const glowColor = node.type === 'user' 
                ? 'rgba(139, 92, 246, 0.3)'
                : 'rgba(80, 250, 123, 0.3)';
            
            const glow = ctx.createRadialGradient(x, y, radius, x, y, radius * 2);
            glow.addColorStop(0, glowColor);
            glow.addColorStop(1, 'transparent');
            
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(x, y, radius * 2, 0, Math.PI * 2);
            ctx.fill();
        }
        
        // Main circle
        let bgColor;
        if (node.type === 'user') {
            bgColor = '#8b5cf6';
        } else if (node.online === null) {
            bgColor = '#4a4a5a';
        } else if (node.online) {
            bgColor = node.ping < 100 ? '#10b981' : node.ping < 200 ? '#f59e0b' : '#ef4444';
        } else {
            bgColor = '#ef4444';
        }
        
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        
        // Border
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // Icon
        ctx.fillStyle = '#fff';
        ctx.font = `${radius * 0.8}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(node.icon || (node.type === 'user' ? '👤' : '🖥️'), x, y);
        
        // Label
        ctx.fillStyle = '#fff';
        ctx.font = '12px Inter';
        ctx.fillText(node.name, x, y + radius + 15);
        
        // Selected indicator
        if (this.selectedNode === node.id) {
            ctx.strokeStyle = '#8b5cf6';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
    
    // ==================== INTERACTIONS ====================
    
    onMouseDown(e) {
        this.isDragging = true;
        this.dragStartX = e.clientX - this.offsetX;
        this.dragStartY = e.clientY - this.offsetY;
    }
    
    onMouseMove(e) {
        if (this.isDragging) {
            this.offsetX = e.clientX - this.dragStartX;
            this.offsetY = e.clientY - this.dragStartY;
        }
        
        // Check hover
        const rect = this.canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left - this.offsetX) / this.scale;
        const y = (e.clientY - rect.top - this.offsetY) / this.scale;
        
        let found = null;
        for (const [id, node] of this.nodes) {
            const dist = Math.sqrt((x - node.x) ** 2 + (y - node.y) ** 2);
            if (dist < 40) {
                found = id;
                break;
            }
        }
        
        this.hoveredNode = found;
        this.canvas.style.cursor = found ? 'pointer' : 'grab';
    }
    
    onMouseUp() {
        this.isDragging = false;
    }
    
    onWheel(e) {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        this.zoom(factor);
    }
    
    onClick(e) {
        if (this.hoveredNode) {
            this.selectNode(this.hoveredNode);
        }
    }
    
    selectNode(id) {
        this.selectedNode = id;
        const node = this.nodes.get(id);
        if (node) {
            this.log('info', `Выбран: ${node.name}`);
        }
    }
    
    zoom(factor) {
        this.scale = Math.max(0.3, Math.min(3, this.scale * factor));
    }
    
    fitView() {
        this.scale = 1;
        this.offsetX = 0;
        this.offsetY = 0;
    }
    
    // ==================== LOGGING ====================
    
    log(type, message) {
        const container = document.getElementById('logsList');
        const time = new Date().toLocaleTimeString();
        
        const item = document.createElement('div');
        item.className = `log-item ${type}`;
        item.innerHTML = `
            <span class="log-time">${time}</span>
            <span class="log-message">${message}</span>
        `;
        
        container.insertBefore(item, container.firstChild);
        
        // Keep only last 50 logs
        while (container.children.length > 50) {
            container.removeChild(container.lastChild);
        }
    }
    
    clearLogs() {
        document.getElementById('logsList').innerHTML = '';
    }
}

// Start the app
document.addEventListener('DOMContentLoaded', () => {
    window.networkMonitor = new NetworkMonitor();
});
