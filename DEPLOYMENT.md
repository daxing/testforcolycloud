# 部署前准备

## 构建前端

在部署到 Colyseus Cloud 之前，需要先构建前端：

```bash
cd frontend
npm run build
cd ..
```

这会将前端构建到 `public/` 目录，然后在 Colyseus Cloud 上就可以通过后端提供静态文件服务。

## 部署到 Colyseus Cloud

### 方法 1: 使用 Colyseus CLI

```bash
# 登录
npx colyseus-cloud login

# 设置版本号并部署
SERVER_VERSION=1.0.0 npx colyseus-cloud deploy
```

### 方法 2: 更新版本并重新部署

```bash
# 修改代码后，设置新版本号
SERVER_VERSION=2.0.0 npx colyseus-cloud deploy
```

## 环境变量配置

在 Colyseus Cloud 控制台设置以下环境变量：

- `SERVER_VERSION`: 服务器版本号（用于热更新测试）
- `NODE_ENV`: production

## 测试热更新

1. 部署版本 1.0.0
2. 前端连接并记录状态
3. 部署版本 2.0.0
4. 观察客户端是否自动重连并保持状态
