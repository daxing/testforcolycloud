import { Room, Client } from "@colyseus/core";
import { MyRoomState, Player } from "./schema/MyRoomState";

export class MyRoom extends Room<MyRoomState> {
  maxClients = 20;

  onCreate (options: any) {
    console.log("MyRoom created!", options);

    // Colyseus 0.16+ recommended: register schema state via setState()
    this.setState(new MyRoomState());
    
    // 消息处理：增加计数器
    this.onMessage("increment", (client, message) => {
      this.state.counter++;
    });

    console.log("MyRoom initialized with version:", this.state.serverVersion);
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
      serverVersion: this.state.serverVersion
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

  onDispose() {
    console.log("MyRoom", this.roomId, "disposing...");
  }

}

