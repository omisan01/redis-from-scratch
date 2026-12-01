const fs = require("fs");
const path = require("path")
const { encodeResp, parseResp } = require("../resp")

const DATA_DIR = path.resolve(__dirname, "../data")

let filePath = path.join(DATA_DIR, "appendonly.aof")
let fileDescriptor = null;


const init = (customPath) => {
    if (customPath) filePath = customPath;
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fileDescriptor = fs.openSync(filePath, "a")
}

const encode = (args) => {
    return encodeResp("array", args)
}


const append = (args) => {
    if (fileDescriptor === null) throw new Error("Aof not initialized")
    let offset = 0;
    const buffer = encode(args)
    while (true) {
        const written = fs.writeSync(fileDescriptor, buffer, offset)
        if (written === 0) throw new Error("Write failure")
        offset += written
        if (offset === buffer.length) break
    }
}

const replay = (executeCommand) => {
    let buffer;
    try {
        buffer = fs.readFileSync(filePath);
    } catch (err) {
        if (err.code === "ENOENT") {
            console.log("AOF file doesn't exist. Starting with an empty database.");
            return;
        }

        throw err;
    }

    let offset = 0;
    while (offset < buffer.length) {
        const result = parseResp(buffer.subarray(offset))
        if (result === null) break;
        if (result.error) {
            throw new Error(`AOF replay failed: ${result.error}`);
        }
        if (result.bytesConsumed < 1) {
            throw new Error("AOF parser made no progress");
        };
        const response = executeCommand(result.args, true);
        if (response.type === "error") {
            throw new Error(`AOF command execution failed: ${response.value}`);
        }
        offset += result.bytesConsumed
    }
}

const close = () => {
    if (fileDescriptor === null) throw new Error("No file opened")
    fs.closeSync(fileDescriptor)
    fileDescriptor = null
}


module.exports = { init, append, encode, close, replay }