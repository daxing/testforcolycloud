import { Schema, type, MapSchema } from "@colyseus/schema";

// 玩家状态
export class Player extends Schema {
  @type("string") name: string = "";
}

// 房间状态 - 用于测试热更新
export class MyRoomState extends Schema {
  @type("number") counter: number = 0;
  @type("string") serverVersion: string = process.env.SERVER_VERSION || "1.0.0";
  // process-level identifier, helps verify if you're still connected to old/new deployment
  @type("string") serverBootId: string = "";
  // optional: set via env (e.g. GIT_SHA) in your deploy pipeline
  @type("string") gitSha: string = "";
  @type({ map: Player }) players = new MapSchema<Player>();
}

