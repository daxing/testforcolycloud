import { Client, Room } from 'colyseus.js';
import './style.css';

// 类型定义 - players 应该是 any，因为它是 MapSchema
interface RoomState {
  counter: number;
  serverVersion: string;
  serverBootId?: string;
  gitSha?: string;
  players: any; // MapSchema 类型
}

// 全局变量
let client: Client | null = null;
let room: Room<RoomState> | null = null;
let connectionStartTime: number | null = null;
let connectionTimeInterval: number | null = null;
let reconnectCount = 0;

// DOM 元素
const statusDiv = document.getElementById('status') as HTMLDivElement;
const serverUrlInput = document.getElementById('serverUrl') as HTMLInputElement;
const roomCodeInput = document.getElementById('roomCode') as HTMLInputElement;
const playerNameInput = document.getElementById('playerName') as HTMLInputElement;
const connectBtn = document.getElementById('connectBtn') as HTMLButtonElement;
const disconnectBtn = document.getElementById('disconnectBtn') as HTMLButtonElement;
const checkVersionBtn = document.getElementById('checkVersionBtn') as HTMLButtonElement;
const simulateReconnectBtn = document.getElementById('simulateReconnectBtn') as HTMLButtonElement;
const incrementBtn = document.getElementById('incrementBtn') as HTMLButtonElement;
const logDiv = document.getElementById('log') as HTMLDivElement;
const sessionIdSpan = document.getElementById('sessionId') as HTMLSpanElement;
const roomIdSpan = document.getElementById('roomId') as HTMLSpanElement;
const serverVersionSpan = document.getElementById('serverVersion') as HTMLSpanElement;
const playerCountSpan = document.getElementById('playerCount') as HTMLSpanElement;
const connectionTimeSpan = document.getElementById('connectionTime') as HTMLSpanElement;
const reconnectCountSpan = document.getElementById('reconnectCount') as HTMLSpanElement;
const counterDiv = document.getElementById('counter') as HTMLDivElement;

// 日志函数
function log(message: string, type: 'info' | 'success' | 'error' = 'info') {
  const time = new Date().toLocaleTimeString();
  const className = type === 'error' ? 'log-error' : (type === 'success' ? 'log-success' : '');
  const entry = document.createElement('div');
  entry.className = `log-entry ${className}`;
  entry.innerHTML = `<span class="log-time">[${time}]</span> ${message}`;
  logDiv.insertBefore(entry, logDiv.firstChild);
}

// 更新状态显示
function updateStatus(status: 'connected' | 'disconnected' | 'connecting', message: string) {
  statusDiv.className = `status ${status}`;
  statusDiv.textContent = message;
}

// 更新连接时长
function updateConnectionTime() {
  if (connectionStartTime) {
    const seconds = Math.floor((Date.now() - connectionStartTime) / 1000);
    connectionTimeSpan.textContent = `${seconds}秒`;
  }
}

// 连接房间
async function connect() {
  if (room) {
    room.leave();
    room = null;
  }

  if (connectionTimeInterval) {
    clearInterval(connectionTimeInterval);
  }

  try {
    updateStatus('connecting', '🔄 正在连接...');
    log('尝试连接到服务器: ' + serverUrlInput.value);

    const roomCode = (roomCodeInput?.value || '').trim();
    if (!roomCode) {
      log('❌ 房间号(roomCode)必填', 'error');
      updateStatus('disconnected', '❌ 房间号必填');
      return;
    }

    client = new Client(serverUrlInput.value);
    room = await client.joinOrCreate<RoomState>("my_room", { 
      roomCode,
      name: playerNameInput.value || undefined 
    });

    connectionStartTime = Date.now();
    connectionTimeInterval = window.setInterval(updateConnectionTime, 1000);

    updateStatus('connected', '✅ 已连接');
    log('✅ 成功连接到房间!', 'success');

    roomIdSpan.textContent = (room as any).roomId ?? '-';
    sessionIdSpan.textContent = room.sessionId;

    const render = (state: RoomState) => {
      counterDiv.textContent = String(state.counter ?? 0);
      // keep UX unchanged: show extra identity in the same field
      const version = String(state.serverVersion ?? '-');
      const boot = state.serverBootId ? ` boot:${state.serverBootId}` : '';
      const sha = state.gitSha ? ` sha:${state.gitSha}` : '';
      serverVersionSpan.textContent = `${version}${boot}${sha}`;
      playerCountSpan.textContent = String(state.players?.size ?? 0);
    };

    let initialized = false;

    // Single source of truth: render on every state change (includes initial snapshot)
    room.onStateChange((state) => {
      if (!initialized) {
        initialized = true;
        log(`📦 初始状态 - 计数器: ${state.counter}`, 'success');

        // Bind player listeners once, after first state arrives
        state.players?.onAdd?.((player: any, sessionId: string) => {
          log(`👤 玩家加入: ${player.name} (${sessionId})`, 'success');
          render(state);
        });

        state.players?.onRemove?.((player: any, sessionId: string) => {
          log(`👋 玩家离开: ${player.name} (${sessionId})`);
          render(state);
        });
      }

      render(state);
    });

    // 监听消息
    room.onMessage("joined", (message: any) => {
      const boot = message.serverBootId ? ` boot:${message.serverBootId}` : '';
      const sha = message.gitSha ? ` sha:${message.gitSha}` : '';
      const sig = message.codeSignature ? ` sig:${message.codeSignature}` : '';
      log(`🎉 加入成功! 玩家: ${message.playerName}${boot}${sha}${sig}`, 'success');
    });

    // 监听断线
    room.onLeave((code) => {
      log(`🚪 离开房间，代码: ${code}`, code === 1000 ? 'info' : 'error');
      updateStatus('disconnected', '❌ 已断开');
      if (connectionTimeInterval) {
        clearInterval(connectionTimeInterval);
      }
      if (code !== 1000) {
        log('⚠️ 非正常断开，可能是服务器重启或网络问题', 'error');
        log('🔄 等待自动重连...', 'info');
        reconnectCount++;
        reconnectCountSpan.textContent = reconnectCount.toString();
      }
    });

  } catch (e: any) {
    log('❌ 连接失败: ' + e.message, 'error');
    updateStatus('disconnected', '❌ 连接失败');
    console.error(e);
  }
}

// 断开连接
function disconnect() {
  if (room) {
    room.leave();
    room = null;
    client = null;
    log('🔌 主动断开连接');
    updateStatus('disconnected', '❌ 已断开');
    if (connectionTimeInterval) {
      clearInterval(connectionTimeInterval);
    }
    connectionStartTime = null;
  }
}

// 增加计数器
function incrementCounter() {
  if (room) {
    room.send("increment");
    log('➕ 发送增加计数器请求');
  } else {
    log('❌ 未连接到房间!', 'error');
  }
}

// 检查服务器版本
async function checkVersion() {
  const serverUrl = serverUrlInput.value;
  try {
    const httpUrl = serverUrl.replace('ws://', 'http://').replace('wss://', 'https://');
    const response = await fetch(`${httpUrl}/version`);
    const data = await response.json();
    const sig = data.codeSignature ? `, 签名: ${data.codeSignature}` : '';
    log(`🔢 服务器版本: ${data.version}${sig}, 运行时间: ${Math.floor(data.uptime)}秒, 时间戳: ${data.timestamp}`, 'success');
  } catch (e: any) {
    log('❌ 无法获取版本信息: ' + e.message, 'error');
  }
}

// 模拟重连测试
function simulateReconnect() {
  if (!room) {
    log('❌ 未连接到房间，无法模拟重连!', 'error');
    return;
  }
  
  log('🧪 模拟断线重连测试...', 'success');
  log('ℹ️ 提示：真实的热更新测试需要在 Colyseus Cloud 控制台部署新版本', 'info');
  
  // 记录当前状态
  const currentCounter = room.state.counter;
  const currentSessionId = room.sessionId;
  
  log(`📝 当前计数器值: ${currentCounter}, 会话ID: ${currentSessionId}`);
  log('⚠️ 30秒内服务器会保持会话，等待重连...');
}

// 绑定事件
connectBtn.addEventListener('click', connect);
disconnectBtn.addEventListener('click', disconnect);
checkVersionBtn.addEventListener('click', checkVersion);
simulateReconnectBtn.addEventListener('click', simulateReconnect);
incrementBtn.addEventListener('click', incrementCounter);

// 回车键连接
serverUrlInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') connect();
});
playerNameInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') connect();
});

// 页面加载提示
log('✅ 页面已加载，准备就绪');
log('💡 提示：连接到房间后，可以打开多个标签页测试多客户端同步');
