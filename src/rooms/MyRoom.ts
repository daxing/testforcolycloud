import { Room, Client } from "@colyseus/core";
import { MyRoomState, Player } from "./schema/MyRoomState";
import { ReqTaskQueue } from "../common/ReqTaskQueue";

// one id per node process
const SERVER_BOOT_ID =
  process.env.SERVER_BOOT_ID ||
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// Change this string to confirm new code was deployed (independent of env vars)
const CODE_SIGNATURE = "code-sig-2026-01-08-02";

const SNAPSHOT_KEY_PREFIX = "my_room:snapshot:";

export class MyRoom extends Room<MyRoomState> {
  maxClients = 20;

  private static activeRooms = new Set<MyRoom>();
  private static shutdownInProgress = false;

  static async beginShutdownAndDrain(reason: string, timeoutMs: number) {
    MyRoom.shutdownInProgress = true;
    const rooms = Array.from(MyRoom.activeRooms);

    // Stop accepting new work first.
    rooms.forEach((room) => room.stopQueue(reason));

    console.log(
      `[drain] begin reason=${reason} rooms=${rooms.length} timeoutMs=${timeoutMs}`
    );

    const results = await Promise.allSettled(
      rooms.map((room) => room.waitForQueueIdle(timeoutMs, reason))
    );

    const rejected = results.filter((r) => r.status === "rejected").length;
    if (rejected > 0) {
      console.warn(`[drain] completed with errors rejected=${rejected}`);
    } else {
      console.log("[drain] completed successfully");
    }
  }

  static async flushAllSnapshots(reason: string) {
    const rooms = Array.from(MyRoom.activeRooms);
    await Promise.allSettled(rooms.map((room) => room.flushSnapshot(reason)));
  }

  private roomCode: string = "default";

  private reqQueue!: ReqTaskQueue;

  private stopQueue(reason: string) {
    try {
      // Prevent new clients from joining while draining.
      this.lock();
    } catch {}

    if (this.reqQueue) {
      this.reqQueue.stop(reason);
      console.log(
        `[drain] stopQueue roomId=${this.roomId} roomCode=${this.roomCode} pending=${this.reqQueue.pendingCount} reason=${reason}`
      );
    }
  }

  private async waitForQueueIdle(timeoutMs: number, reason: string) {
    if (!this.reqQueue) {
      return;
    }
    await this.reqQueue.waitForIdle(timeoutMs, reason);
  }

  private get snapshotKey() {
    return `${SNAPSHOT_KEY_PREFIX}${this.roomCode}`;
  }

  private normalizeRoomCode(input: unknown): string | null {
    const roomCode = String(input || "").trim();
    if (!roomCode) {
      return null;
    }

    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(roomCode)) {
      return null;
    }

    return roomCode;
  }

  private async restoreSnapshotIfAny() {
    // Presence is configured in app.config.ts (RedisPresence when REDIS_URI exists).
    // Without Redis, this won't survive real process restarts.
    const presence: any = this.presence as any;
    if (!presence || typeof presence.get !== "function") {
      return;
    }

    const raw = await presence.get(this.snapshotKey);
    if (!raw) {
      console.log(`[snapshot] restore miss roomCode=${this.roomCode} key=${this.snapshotKey}`);
      return;
    }

    try {
      const data = JSON.parse(raw);
      if (typeof data?.counter === "number") {
        this.state.counter = data.counter;
      }

      console.log(
        `[snapshot] restored roomCode=${this.roomCode} key=${this.snapshotKey}` +
          ` counter=${this.state.counter} reason=${String(data?.reason ?? "-")}` +
          ` savedAt=${String(data?.savedAt ?? "-")}`
      );
    } catch (e) {
      console.warn("Failed to parse snapshot:", e);
    }
  }

  private async saveSnapshot(reason: string) {
    const presence: any = this.presence as any;
    if (!presence || typeof presence.set !== "function") {
      return;
    }

    const payload = {
      roomCode: this.roomCode,
      counter: this.state.counter,
      serverVersion: this.state.serverVersion,
      savedAt: new Date().toISOString(),
      reason,
    };

    try {
      await presence.set(this.snapshotKey, JSON.stringify(payload));

      console.log(
        `[snapshot] saved roomId=${this.roomId} roomCode=${this.roomCode}` +
          ` key=${this.snapshotKey} counter=${this.state.counter}` +
          ` reason=${reason} savedAt=${payload.savedAt}`
      );
    } catch (e) {
      console.warn("Failed to save snapshot:", e);
    }
  }

  public async flushSnapshot(reason: string) {
    await this.saveSnapshot(reason);
  }

  private async cleanupSnapshotIfAny() {
    const presence: any = this.presence as any;
    if (!presence || typeof presence.del !== "function") {
      return;
    }

    try {
      await presence.del(this.snapshotKey);

      console.log(
        `[snapshot] cleaned roomId=${this.roomId} roomCode=${this.roomCode}` +
          ` key=${this.snapshotKey}`
      );
    } catch (e) {
      console.warn("Failed to cleanup snapshot:", e);
    }
  }

  // Reject join attempts without a valid roomCode.
  async onAuth(_client: Client, options: any) {
    if (MyRoom.shutdownInProgress) {
      throw new Error("server is shutting down");
    }
    const roomCode = this.normalizeRoomCode(options?.roomCode || options?.code);
    if (!roomCode) {
      throw new Error("roomCode is required (1-32 chars: a-zA-Z0-9_-)");
    }
    return true;
  }

  async onCreate (options: any) {
    console.log("MyRoom created!", options);

    // Colyseus 0.16+ recommended: register schema state via setState()
    this.setState(new MyRoomState());

    // roomCode drives matchmaking (filterBy) and snapshot key
    const roomCode = this.normalizeRoomCode(options?.roomCode || options?.code);
    if (!roomCode) {
      throw new Error("roomCode is required (1-32 chars: a-zA-Z0-9_-)");
    }
    this.roomCode = roomCode;
    this.setMetadata({ roomCode: this.roomCode });

    this.reqQueue = new ReqTaskQueue({
      name: `my_room:${this.roomCode}:${this.roomId}`,
    });

    MyRoom.activeRooms.add(this);

    // stamp server identity into room state
    this.state.serverBootId = SERVER_BOOT_ID;
    this.state.gitSha = process.env.GIT_SHA || "";

    // restore snapshot (if any)
    await this.restoreSnapshotIfAny();
    
    // 消息处理：增加计数器
    this.onMessage("increment", (client, message) => {
      void this.reqQueue.enqueue("increment", async () => {
        this.state.counter++;
      }).catch((e) => {
        // best-effort: ignore new requests during shutdown
        if (!MyRoom.shutdownInProgress) {
          console.warn("[queue] failed to handle increment:", e);
        }
      });
    });

    console.log("MyRoom initialized with version:", this.state.serverVersion);
  }

  onBeforeShutdown() {
    return super.onBeforeShutdown();
  }

  onJoin (client: Client, options: any) {
    console.log(`Client ${client.sessionId} joined!`);
    
    const player = new Player();
    player.name = options.name || `Player${Math.floor(Math.random() * 1000)}`;
    
    this.state.players.set(client.sessionId, player);
    
    // 通知客户端加入成功
    client.send("joined", {
      sessionId: client.sessionId,
      playerName: player.name,
      serverVersion: this.state.serverVersion,
      serverBootId: this.state.serverBootId,
      gitSha: this.state.gitSha,
      codeSignature: CODE_SIGNATURE
    });
  }

  async onLeave (client: Client, consented: boolean) {
    console.log(`Client ${client.sessionId} left! Consented: ${consented}`);
    
    try {
      if (consented) {
        // 客户端主动离开
        this.state.players.delete(client.sessionId);
      } else {
        // 异常断线，允许重连 - 这是热更新测试的关键
        if (MyRoom.shutdownInProgress) {
          // During shutdown, do not wait for reconnections.
          throw new Error("server is shutting down");
        }
        console.log(`Allowing reconnection for ${client.sessionId}...`);
        await this.allowReconnection(client, 30); // 30秒重连窗口
        console.log(`Client ${client.sessionId} reconnected!`);
      }
    } catch (e) {
      // 重连超时，移除玩家
      console.log(`Client ${client.sessionId} reconnection timeout`);
      this.state.players.delete(client.sessionId);
    }
  }

  async onDispose() {
    MyRoom.activeRooms.delete(this);

    // Normal lifecycle: room disposed because it's empty → cleanup snapshots.
    // During server shutdown, keep snapshots for restart recovery.
    if (!MyRoom.shutdownInProgress) {
      await this.cleanupSnapshotIfAny();
    }

    console.log("MyRoom", this.roomId, "disposing...");
  }

}

