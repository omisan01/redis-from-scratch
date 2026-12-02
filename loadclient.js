const net = require("net");
const fs = require("fs");

const PORT = 6379;
const HOST = "127.0.0.1";

const encode = (args) => {
    let out = `*${args.length}\r\n`;
    for (const a of args) {
        const s = String(a);
        out += `$${Buffer.byteLength(s)}\r\n${s}\r\n`;
    }
    return out;
};

let next = 0;        // index of the write currently in flight
let lastAcked = -1;  // highest index the server answered +OK for
let buffer = "";

const socket = net.connect(PORT, HOST, () => {
    console.log("connected, sending writes (kill the server now-ish)...");
    sendNext();
});

const sendNext = () => {
    socket.write(encode(["SET", `key:${next}`, String(next)]));
};

socket.on("data", (chunk) => {
    buffer += chunk.toString();
    let end;
    while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (line === "+OK") {
            lastAcked = next;
            if (lastAcked % 1000 === 0) console.log("acked", lastAcked);
            next++;
            sendNext();
        } else {
            console.error("unexpected reply:", line);
            socket.destroy();
            return;
        }
    }
});

socket.on("error", () => { });

socket.on("close", () => {
    fs.writeFileSync("last-acked.txt", String(lastAcked));
    console.log(`\nconnection lost. last acknowledged index: ${lastAcked}`);
    console.log(`(index ${next} was in flight and may or may not be in the log)`);
});