import config from "@colyseus/tools";
import { monitor } from "@colyseus/monitor";
import { playground } from "@colyseus/playground";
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

/**
 * Import your Room files
 */
import { MyRoom } from "./rooms/MyRoom";

export default config({

    // Enable Redis presence/driver when REDIS_URI/REDIS_URL is set.
    options: {
        ...redisOptions,
    },

    initializeGameServer: (gameServer) => {
        /**
         * Define your room handlers:
         */
        gameServer.define('my_room', MyRoom);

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
        console.log("🎮 Colyseus Cloud 热更新测试服务器");
        console.log(`🔢 服务器版本: ${process.env.SERVER_VERSION || "1.0.0"}`);
        console.log("📚 测试说明:");
        console.log("   1. 前端访问 http://localhost:3000");
        console.log("   2. 部署新版本时设置不同的 SERVER_VERSION 环境变量");
        console.log("   3. 观察客户端是否能保持连接并同步新版本号");
    }
});

