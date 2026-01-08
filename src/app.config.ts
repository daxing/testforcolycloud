import config from "@colyseus/tools";
import { monitor } from "@colyseus/monitor";
import { playground } from "@colyseus/playground";
import { matchMaker } from "@colyseus/core";
import { RedisDriver } from "@colyseus/redis-driver";
import { RedisPresence } from "@colyseus/redis-presence";

// Change this string to confirm new code was deployed (independent of env vars)
const CODE_SIGNATURE = "code-sig-2026-01-08-01";

// @colyseus/tools reads Redis connection from REDIS_URI.
// Many platforms provide REDIS_URL instead, so map it for convenience.
if (!process.env.REDIS_URI) {
    process.env.REDIS_URI = process.env.REDIS_URL || process.env.REDIS_TLS_URL;
}

// Enable Redis whenever a connection URI is provided.
// This makes local and Cloud behavior consistent.
const redisUri = process.env.REDIS_URI;
const redisOptions = redisUri
    ? {
        driver: new RedisDriver(redisUri),
        presence: new RedisPresence(redisUri),
    }
    : {};

// When running multiple local processes (e.g. pm2 instances), @colyseus/tools will
// offset the listening port by NODE_APP_INSTANCE (2567 + instance).
// Expose a per-process publicAddress so the client can connect to the correct process.
const basePort = Number(process.env.PORT || 2567);
const hasPm2Instance = process.env.NODE_APP_INSTANCE !== undefined;
const processNumber = hasPm2Instance ? Number(process.env.NODE_APP_INSTANCE) : 0;
const inferredLocalPublicAddress = hasPm2Instance
    ? `localhost:${basePort + processNumber}`
    : undefined;
const publicAddress =
    process.env.PUBLIC_ADDRESS ||
    (process.env.COLYSEUS_CLOUD === undefined ? inferredLocalPublicAddress : undefined);

/**
 * Import your Room files
 */
import { MyRoom } from "./rooms/MyRoom";

export default config({

    // Enable Redis presence/driver when REDIS_URI/REDIS_URL is set.
    options: {
        ...redisOptions,
        ...(publicAddress ? { publicAddress } : {}),
        // Explicitly enable graceful shutdown so the process waits for
        // async hooks (onLeave/onDispose/onBeforeShutdown) during SIGTERM/SIGINT.
        gracefullyShutdown: true,
    },

    initializeGameServer: (gameServer) => {
        /**
         * Define your room handlers:
         */
        // Match rooms deterministically by client-provided roomCode.
        gameServer.define('my_room', MyRoom).filterBy(["roomCode"]);

        // Ensure room snapshots are flushed before the server begins shutdown.
        // (Server.onBeforeShutdown is awaited; Room.onBeforeShutdown is not.)
        gameServer.onBeforeShutdown(async () => {
            try {
                console.log("[shutdown] server onBeforeShutdown: draining room queues...");
                await MyRoom.beginShutdownAndDrain("serverBeforeShutdown", 5000);
                console.log("[shutdown] server onBeforeShutdown: room queues drained.");
                console.log("[shutdown] server onBeforeShutdown: flushing room snapshots...");
                await MyRoom.flushAllSnapshots("serverBeforeShutdown");
                console.log("[shutdown] server onBeforeShutdown: room snapshots flushed.");
            } catch (e) {
                console.warn("Failed to flush snapshots on server shutdown:", e);
            }
        });

    },

    initializeExpress: (app) => {
        /**
         * Bind your custom express routes here:
         * Read more: https://expressjs.com/en/starter/basic-routing.html
         */

        // 版本端点 - 用于测试热更新
        app.get("/version", (req, res) => {
            res.json({
                version: process.env.SERVER_VERSION || "1.0.0",
                serverBootId: process.env.SERVER_BOOT_ID || null,
                gitSha: process.env.GIT_SHA || null,
                codeSignature: CODE_SIGNATURE,
                timestamp: new Date().toISOString(),
                uptime: process.uptime()
            });
        });

        // 根据“房间号(roomCode)”进入或创建房间。
        // 前端先调用此接口获取 roomId，再使用 colyseus.js 的 joinById(roomId) 连接。
        app.get("/roomByCode/:code", async (req, res) => {
            try {
                const roomCode = String(req.params.code || "").trim();
                if (!roomCode) {
                    return res.status(400).json({ error: "roomCode is required" });
                }

                // keep it simple & safe for URLs/logs
                if (!/^[a-zA-Z0-9_-]{1,32}$/.test(roomCode)) {
                    return res.status(400).json({ error: "invalid roomCode (use 1-32 chars: a-zA-Z0-9_- )" });
                }

                const listings: any[] = await matchMaker.query({ name: "my_room" } as any);
                const existing = listings.find((l) => l?.metadata?.roomCode === roomCode);
                if (existing?.roomId) {
                    return res.json({ roomId: existing.roomId, created: false, roomCode });
                }

                const createdRoom: any = await matchMaker.createRoom("my_room", { roomCode } as any);
                return res.json({ roomId: createdRoom.roomId, created: true, roomCode });

            } catch (e: any) {
                console.error("/roomByCode failed:", e);
                return res.status(500).json({ error: e?.message || "internal error" });
            }
        });

        // 健康检查
        app.get("/health", (req, res) => {
            res.json({ status: "ok" });
        });

        app.get("/hello_world", (req, res) => {
            res.send("It's time to kick ass and chew bubblegum!");
        });

        /**
         * Use @colyseus/playground
         * (It is not recommended to expose this route in a production environment)
         */
        if (process.env.NODE_ENV !== "production") {
            app.use("/", playground());
        }

        /**
         * Use @colyseus/monitor
         * It is recommended to protect this route with a password
         * Read more: https://docs.colyseus.io/tools/monitor/#restrict-access-to-the-panel-using-a-password
         */
        app.use("/monitor", monitor());
    },


    beforeListen: () => {
        /**
         * Before before gameServer.listen() is called.
         */
        console.log("[boot] PORT=", process.env.PORT || "(default 2567)");
        console.log("[boot] NODE_APP_INSTANCE=", process.env.NODE_APP_INSTANCE || "(unset)");
        console.log("[boot] inferredLocalPublicAddress=", inferredLocalPublicAddress || "(unset)");
        console.log("[boot] publicAddress=", publicAddress || "(unset)");
        console.log("[boot] redis=", redisUri ? "enabled" : "disabled");
        console.log("🎮 Colyseus Cloud 热更新测试服务器");
        console.log(`🔢 服务器版本: ${process.env.SERVER_VERSION || "1.0.0"}`);
        console.log("📚 测试说明:");
        console.log("   1. 前端访问 http://localhost:3000");
        console.log("   2. 部署新版本时设置不同的 SERVER_VERSION 环境变量");
        console.log("   3. 观察客户端是否能保持连接并同步新版本号");
    }
});

