# Colyseus Cloud 热更新测试项目

这是一个基于官方模板创建的 Colyseus 项目，专门用于测试 Colyseus Cloud 的热更新功能。

## 🎯 项目目标

**核心测试场景：** 验证在 Colyseus Cloud 上部署新版本代码时，已连接的客户端能否：
- ✅ 自动重连而无需手动刷新页面
- ✅ 保持所有状态数据不丢失（计数器、玩家信息等）
- ✅ 无感知地切换到新版本服务器
- ✅ 会话ID和房间ID保持不变

## 🚀 快速开始

### 1. 安装依赖

```bash
# 安装后端依赖
npm install

# 安装前端依赖
cd frontend
npm install
cd ..
```

### 2. 启动开发服务器

**终端 1 - 启动后端服务器：**
```bash
npm start
```

服务器将在 `ws://localhost:2567` 启动。

**终端 2 - 启动前端开发服务器：**
```bash
cd frontend
npm run dev
```

前端将在 `http://localhost:3000` 启动。

### 3. 访问测试客户端

打开浏览器访问：
- **测试客户端**: http://localhost:3000 （Vite 前端）
- **Colyseus Playground**: http://localhost:2567/
- **Monitor 面板**: http://localhost:2567/monitor

## 📦 项目结构

```
src/
├── index.ts                          # 入口文件
├── app.config.ts                     # Colyseus 服务器配置
└── rooms/
    ├── MyRoom.ts                     # 房间逻辑（包含重连机制）
    └── schema/
        └── MyRoomState.ts            # 状态定义（计数器、玩家等）

frontend/                             # 前端测试客户端（Vite + TypeScript）
├── src/
│   ├── main.ts                       # 客户端主逻辑（使用 colyseus.js）
│   └── style.css                     # 样式文件
├── index.html                        # HTML 模板
├── vite.config.ts                    # Vite 配置（代理API请求到后端）
├── tsconfig.json                     # TypeScript 配置
└── package.json                      # 前端依赖

loadtest/
└── example.ts                        # 压力测试脚本
```

## 🧪 本地测试流程

### 基础功能测试

1. 启动后端：`npm start`
2. 启动前端：`cd frontend && npm run dev`
3. 打开测试客户端：http://localhost:3000
4. 点击"连接房间"
5. 点击"增加计数"测试状态同步
6. 打开多个浏览器标签页测试多客户端同步

### 模拟热更新测试

由于本地开发时使用 `tsx watch`，代码修改会自动重启服务器。你可以通过以下步骤模拟热更新：

1. **连接并记录状态**
   - 打开测试客户端并连接
   - 点击几次"增加计数"，记录当前计数值（例如：5）
   - 记录会话ID和房间ID

2. **修改代码触发重启**
   - 打开 `src/rooms/MyRoom.ts`
   - 修改任意代码（例如添加一行注释）
   - 服务器会自动重启

3. **验证客户端行为**
   - 观察客户端是否显示"正在重连..."
   - 检查计数器值是否保持为 5（状态保持）
   - 验证会话ID和房间ID是否不变
   - 尝试再次点击"增加计数"，确认功能正常

## ☁️ Colyseus Cloud 部署与测试

### 部署到 Colyseus Cloud

1. **登录 Colyseus Cloud CLI**
   ```bash
   npx colyseus-cloud login
   ```

2. **初始部署（版本 1.0.0）**
   ```bash
   # 设置环境变量
   export SERVER_VERSION=1.0.0
   
   # 部署
   npx colyseus-cloud deploy
   ```

3. **连接并测试**
   - 获取部署后的服务器地址（例如：`wss://your-app.colyseus.cloud`）
   - 在测试客户端中输入服务器地址
   - 连接房间，增加计数器到某个值（例如：10）

4. **部署新版本（版本 2.0.0）**
   ```bash
   # 修改代码（例如在 MyRoom.ts 中添加新日志）
   
   # 设置新版本号
   export SERVER_VERSION=2.0.0
   
   # 重新部署
   npx colyseus-cloud deploy
   ```

5. **验证热更新效果**
   - **不要刷新**测试客户端页面
   - 观察事件日志中的重连提示
   - 检查"服务器版本"是否更新为 2.0.0
   - 验证计数器值是否仍为 10（状态保持）
   - 验证会话ID和房间ID是否不变
   - 点击"增加计数"确认功能正常

### 期望结果

✅ **成功的热更新应该表现为：**
- 客户端短暂断线后自动重连（30秒内）
- 所有状态数据完整保留
- 服务器版本号自动更新
- 用户无需任何手动操作

❌ **失败的表现：**
- 客户端无法重连
- 状态数据丢失（计数器归零）
- 会话ID或房间ID变化
- 需要手动刷新页面

## 🔧 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `PORT` | 服务器端口 | `2567` |
| `SERVER_VERSION` | 服务器版本标识（用于热更新测试） | `1.0.0` |
| `NODE_ENV` | 运行环境 | `development` |
| `REDIS_URI` | Redis 连接（用于多节点 presence/driver 协调） | - |
| `REDIS_URL` | `REDIS_URI` 的别名（项目会自动映射） | - |

## 📝 关键实现细节

### 1. 重连机制（MyRoom.ts）

```typescript
async onLeave(client: Client, consented: boolean) {
  if (!consented) {
    // 异常断线时允许30秒重连窗口
    await this.allowReconnection(client, 30);
  }
}
```

### 2. 状态定义（MyRoomState.ts）

使用 `@colyseus/schema` 装饰器定义可同步的状态：
- `counter`: 共享计数器
- `serverVersion`: 服务器版本号
- `players`: 玩家Map
- `lastUpdateTime`: 最后更新时间戳

### 3. 版本追踪（app.config.ts）

通过环境变量 `SERVER_VERSION` 追踪服务器版本，客户端可以实时看到版本变化。

## 🐛 故障排查

### 问题1：客户端无法连接

**检查清单：**
- 服务器是否正常运行：`npm start`
- 端口2567是否被占用
- 防火墙设置
- 浏览器控制台是否有错误

### 问题2：热更新后状态丢失

**可能原因：**
- Schema 定义发生不兼容变化
- 房间ID变更导致连接到新房间
- 重连超时（超过30秒）
- 服务器没有正确处理 `onLeave` 事件

**解决方案：**
- 保持 Schema 向后兼容
- 检查 `allowReconnection` 是否正确调用
- 增加重连超时时间
- 查看服务器日志

### 问题3：多客户端状态不同步

**检查：**
- 确认所有客户端连接到同一房间（roomId相同）
- 检查网络延迟
- 使用 Monitor 面板查看房间状态
- 检查 Schema 的 `onChange` 监听是否正确

## 📊 监控和调试

### Colyseus Monitor

访问 http://localhost:2567/monitor 查看：
- 所有活跃房间
- 每个房间的客户端数量
- 房间状态快照
- 服务器性能指标

### 版本检查端点

```bash
curl http://localhost:2567/version
```

返回示例：
```json
{
  "version": "1.0.0",
  "timestamp": "2026-01-08T10:30:00.000Z",
  "uptime": 123.456
}
```

### 压力测试

```bash
npm run loadtest
```

## 📚 相关资源

- [Colyseus 官方文档](https://docs.colyseus.io/)
- [Colyseus Cloud 文档](https://colyseus.io/cloud/)
- [重连机制说明](https://docs.colyseus.io/server/room/#allowreconnection-client-seconds)
- [Schema 文档](https://docs.colyseus.io/state/schema/)

## 📜 License

MIT

