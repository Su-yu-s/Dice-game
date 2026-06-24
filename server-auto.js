const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 获取本机局域网 IP（排除虚拟网卡）
function getIP() {
    const interfaces = require('os').networkInterfaces();
    const candidates = [];
    
    for (const name in interfaces) {
        // 跳过虚拟网卡
        const lowerName = name.toLowerCase();
        if (lowerName.includes('vmware') || lowerName.includes('virtualbox') || 
            lowerName.includes('vethernet') || lowerName.includes('docker')) {
            continue;
        }
        
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                // 排除虚拟网卡常用IP段
                if (iface.address.startsWith('192.168.5.') ||
                    iface.address.startsWith('192.168.56.') ||
                    iface.address.startsWith('192.168.244.') ||
                    iface.address.startsWith('172.17.')) {
                    continue;
                }
                candidates.push(iface.address);
            }
        }
    }
    
    // 优先10.x或192.168.x
    for (const ip of candidates) {
        if (ip.startsWith('10.') || ip.startsWith('192.168.')) return ip;
    }
    return candidates[0] || 'localhost';
}

const IP = getIP();
const PORT = 3000;

// WebSocket 客户端
const clients = new Map(); // socket -> { group: number | null }

// 游戏数据
let gameData = {
    1: { counts: [0,0,0,0,0,0], last: [] },
    2: { counts: [0,0,0,0,0,0], last: [] },
    3: { counts: [0,0,0,0,0,0], last: [] },
    4: { counts: [0,0,0,0,0,0], last: [] }
};

// 组占用状态: { 1: socket | null, 2: socket | null, ... }
let groupOwners = { 1: null, 2: null, 3: null, 4: null };

// 获取组状态
function getGroupStatus() {
    return {
        1: groupOwners[1] !== null,
        2: groupOwners[2] !== null,
        3: groupOwners[3] !== null,
        4: groupOwners[4] !== null
    };
}

// 释放某个socket占用的组
function releaseGroup(socket) {
    for (let g = 1; g <= 4; g++) {
        if (groupOwners[g] === socket) {
            groupOwners[g] = null;
            console.log(`[释放] 第${g}组已释放`);
            return g;
        }
    }
    return null;
}

// MIME 类型
const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.ico': 'image/x-icon'
};

// HTTP 服务器
const server = http.createServer((req, res) => {
    let filePath = req.url === '/' ? '/teacher-auto.html' : req.url;
    filePath = path.join(__dirname, filePath);
    
    const ext = path.extname(filePath);
    const contentType = mimeTypes[ext] || 'text/plain';
    
    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404);
            res.end('File not found');
            return;
        }
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(data);
    });
});

// WebSocket 握手
server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    const hash = crypto.createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64');
    
    socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        'Sec-WebSocket-Accept: ' + hash + '\r\n\r\n'
    );
    
    clients.set(socket, { group: null });
    console.log(`[连接] 新客户端连接，当前 ${clients.size} 个`);
    
    // 发送当前数据和组状态
    const syncData = {
        1: { counts: [...gameData[1].counts], last: [...gameData[1].last] },
        2: { counts: [...gameData[2].counts], last: [...gameData[2].last] },
        3: { counts: [...gameData[3].counts], last: [...gameData[3].last] },
        4: { counts: [...gameData[4].counts], last: [...gameData[4].last] }
    };
    sendToSocket(socket, { type: 'sync', data: syncData });
    sendToSocket(socket, { type: 'groupStatus', status: getGroupStatus() });
    
    socket.on('data', (buffer) => {
        try {
            const message = decodeWebSocket(buffer);
            if (!message) return;
            
            const data = JSON.parse(message);
            
            if (data.type === 'selectGroup') {
                const { group } = data;
                if (group >= 1 && group <= 4) {
                    if (groupOwners[group] === null) {
                        // 先释放该socket之前占用的组
                        releaseGroup(socket);
                        // 占用新组
                        groupOwners[group] = socket;
                        clients.get(socket).group = group;
                        console.log(`[选组] 第${group}组被选择`);
                        // 通知该客户端选择成功
                        sendToSocket(socket, { type: 'selectResult', success: true, group: group });
                        // 广播组状态更新
                        broadcast({ type: 'groupStatus', status: getGroupStatus() });
                    } else if (groupOwners[group] === socket) {
                        // 已经是自己的组
                        sendToSocket(socket, { type: 'selectResult', success: true, group: group });
                    } else {
                        // 组已被占用
                        sendToSocket(socket, { type: 'selectResult', success: false, group: group, reason: 'occupied' });
                    }
                }
            } else if (data.type === 'throw') {
                const { group, value } = data;
                // 验证该socket是否拥有该组
                if (group >= 1 && group <= 4 && value >= 1 && value <= 6 && groupOwners[group] === socket) {
                    gameData[group].counts[value - 1]++;
                    gameData[group].last.push(value);
                    if (gameData[group].last.length > 5) {
                        gameData[group].last.shift();
                    }
                    console.log(`[投掷] 第${group}组投出 ${value} 点`);
                    broadcast({ 
                        type: 'throw', 
                        group, 
                        value,
                        counts: [...gameData[group].counts],
                        last: [...gameData[group].last]
                    });
                }
            } else if (data.type === 'reset') {
                gameData = {
                    1: { counts: [0,0,0,0,0,0], last: [] },
                    2: { counts: [0,0,0,0,0,0], last: [] },
                    3: { counts: [0,0,0,0,0,0], last: [] },
                    4: { counts: [0,0,0,0,0,0], last: [] }
                };
                console.log('[重置] 数据已清空');
                // 深拷贝发送
                const resetData = {
                    1: { counts: [0,0,0,0,0,0], last: [] },
                    2: { counts: [0,0,0,0,0,0], last: [] },
                    3: { counts: [0,0,0,0,0,0], last: [] },
                    4: { counts: [0,0,0,0,0,0], last: [] }
                };
                // 同时重置组占用状态
                groupOwners = { 1: null, 2: null, 3: null, 4: null };
                clients.forEach((info) => { info.group = null; });
                broadcast({ type: 'sync', data: resetData });
                broadcast({ type: 'groupStatus', status: getGroupStatus() });
                console.log('[重置] 组占用状态已清空');
            }
        } catch (e) {}
    });
    
    socket.on('close', () => {
        const releasedGroup = releaseGroup(socket);
        clients.delete(socket);
        console.log(`[断开] 客户端断开，剩余 ${clients.size} 个`);
        // 如果释放了组，广播更新
        if (releasedGroup) {
            broadcast({ type: 'groupStatus', status: getGroupStatus() });
        }
    });
    
    socket.on('error', () => {
        releaseGroup(socket);
        clients.delete(socket);
        broadcast({ type: 'groupStatus', status: getGroupStatus() });
    });
});

// WebSocket 解码
function decodeWebSocket(buffer) {
    if (buffer.length < 2) return null;
    const secondByte = buffer[1];
    const masked = (secondByte & 0x80) !== 0;
    let payloadLength = secondByte & 0x7f;
    let offset = 2;
    
    if (payloadLength === 126) {
        payloadLength = buffer.readUInt16BE(2);
        offset = 4;
    } else if (payloadLength === 127) {
        payloadLength = Number(buffer.readBigUInt64BE(2));
        offset = 10;
    }
    
    if (masked) {
        const mask = buffer.slice(offset, offset + 4);
        offset += 4;
        const data = buffer.slice(offset, offset + payloadLength);
        for (let i = 0; i < data.length; i++) {
            data[i] ^= mask[i % 4];
        }
        return data.toString('utf8');
    }
    return buffer.slice(offset, offset + payloadLength).toString('utf8');
}

// WebSocket 编码
function encodeWebSocket(message) {
    const data = Buffer.from(message);
    const length = data.length;
    let header;
    
    if (length < 126) {
        header = Buffer.alloc(2);
        header[0] = 0x81;
        header[1] = length;
    } else if (length < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x81;
        header[1] = 126;
        header.writeUInt16BE(length, 2);
    } else {
        header = Buffer.alloc(10);
        header[0] = 0x81;
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(length), 2);
    }
    
    return Buffer.concat([header, data]);
}

// 发送消息
function sendToSocket(socket, data) {
    try {
        socket.write(encodeWebSocket(JSON.stringify(data)));
    } catch (e) {}
}

// 广播
function broadcast(data) {
    const encoded = encodeWebSocket(JSON.stringify(data));
    for (const [socket, info] of clients) {
        try { socket.write(encoded); } catch (e) {}
    }
}

// 启动
server.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('========================================');
    console.log('   🎲 骰子游戏服务器已启动！');
    console.log('========================================');
    console.log('');
    console.log(`📱 教师端：http://localhost:${PORT}/teacher-auto.html`);
    console.log(`📱 学生端：http://${IP}:${PORT}/student-ipad.html`);
    console.log('');
    console.log('💡 iPad 访问上面的学生端地址');
    console.log('');
});
