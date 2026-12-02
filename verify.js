const net = require("net");
const fs = require("fs");

const lastAcked = Number(fs.readFileSync("last-acked.txt", "utf8"));
if (lastAcked < 0) {
    console.log("nothing was acknowledged, nothing to verify");
    process.exit(0);
}

const encode = (args) => {
    let out = `*${args.length}\r\n`;
    for (const a of args) {
        const s = String(a);
        out += `$${Buffer.byteLength(s)}\r\n${s}\r\n`;
    }
    return out;
};

const socket = net.connect(6379, "127.0.0.1");
let buffer = Buffer.alloc(0);
let i = 0;
const missing = [];
let wrong = 0;

const ask = () => socket.write(encode(["GET", `key:${i}`]));

const done = () => {
    console.log(`checked keys 0..${lastAcked}`);
    console.log(`missing: ${missing.length}${missing.length ? " (first few: " + missing.slice(0, 5).join(", ") + ")" : ""}`);
    console.log(`wrong value: ${wrong}`);
    console.log(missing.length === 0 && wrong === 0 ? "PASS: no acknowledged write was lost" : "FAIL");
    socket.destroy();
};

socket.on("connect", ask);

socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
        const crlf = buffer.indexOf("\r\n");
        if (crlf === -1) return;
        const header = buffer.subarray(0, crlf).toString();

        if (header === "$-1") {
            missing.push(i);
            buffer = buffer.subarray(crlf + 2);
        } else if (header[0] === "$") {
            const len = Number(header.slice(1));
            if (buffer.length < crlf + 2 + len + 2) return;
            const value = buffer.subarray(crlf + 2, crlf + 2 + len).toString();
            if (value !== String(i)) wrong++;
            buffer = buffer.subarray(crlf + 2 + len + 2);
        } else {
            console.error("unexpected reply:", header);
            socket.destroy();
            return;
        }

        i++;
        if (i > lastAcked) return done();
        ask();
    }
});