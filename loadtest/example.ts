import { Client, Room } from "colyseus.js";
import { cli, Options } from "@colyseus/loadtest";

export async function main(options: Options) {
    const client = new Client(options.endpoint);
    const roomCode = String(options.roomId || "loadtest")
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .slice(0, 32) || "loadtest";
    const room: Room = await client.joinOrCreate(options.roomName, {
        roomCode,
    });

    console.log("joined successfully!");

    room.onMessage("message-type", (payload) => {
        // logic
    });

    room.onStateChange((state) => {
        console.log("state change:", state);
    });

    room.onLeave((code) => {
        console.log("left");
    });
}

cli(main);
