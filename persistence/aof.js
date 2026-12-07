const fs = require("fs");
const path = require("path")
const { encodeResp, parseResp } = require("../resp")

const DATA_DIR = path.resolve(__dirname, "../data")

let filePath = path.join(DATA_DIR, "appendonly.aof")
const MAX_RECOVERABLE_TAIL = 64 * 1024;
let fileDescriptor = null;

let fsyncPolicy = "always"
let dirty = false;
let syncInProgress = false
let syncTimer = null
let persistenceError = null

const init = ({ customPath, policy = "always" } = {}) => {
    dirty = false;
    syncInProgress = false;
    syncTimer = null;
    persistenceError = null

    fsyncPolicy = policy
    if (fsyncPolicy !== "always" && fsyncPolicy !== "none" && fsyncPolicy !== "everysec") {
        throw new Error(`Unsupported fsync policy: ${fsyncPolicy}`);
    }
    if (customPath) filePath = customPath;
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fileDescriptor = fs.openSync(filePath, "a")
    if (fsyncPolicy === "everysec") {
        syncTimer = setInterval(() => {
            if (!dirty || syncInProgress || fileDescriptor === null || persistenceError) return;
            const fd = fileDescriptor
            syncInProgress = true
            dirty = false
            fs.fsync(fd, (e) => {
                syncInProgress = false
                if (fd !== fileDescriptor) return;
                if (e) {
                    dirty = true;
                    persistenceError = createAofError("AOF fsync failed", e);
                    console.error("AOF fsync failed:", persistenceError);
                    return;

                }
            })
        }, 1000)

        syncTimer.unref()

    }

}

const encode = (args) => {
    return encodeResp("array", args)
}

const append = (args) => {
    try {
        if (persistenceError) {
            throw new Error("AOF persistence is unhealthy", {
                cause: persistenceError
            });
        }
        if (fileDescriptor === null) throw new Error("Aof not initialized")
        let offset = 0;
        const buffer = encode(args)
        while (true) {
            const written = fs.writeSync(fileDescriptor, buffer, offset)
            if (written === 0) throw new Error("Write failure")

            offset += written
            if (offset === buffer.length) break
        }
        if (fsyncPolicy === "everysec") {
            dirty = true
        }
        if (fsyncPolicy === "always") {
            fs.fsyncSync(fileDescriptor)
        }
    } catch (err) {
        if (err.code === "AOF_FAILURE") throw err;

        throw createAofError("AOF append failed", err);
    }
}

const saveDiscardedTail = (tail, offset) => {
    const discardedPath = `${filePath}.discarded-${Date.now()}-${offset}`
    const fd = fs.openSync(discardedPath, "wx");
    try {
        let written = 0;
        while (written < tail.length) {
            written += fs.writeSync(fd, tail, written);
        }
        fs.fsyncSync(fd)
    } finally {
        fs.closeSync(fd)
    }
    return discardedPath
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
        const incomplete =
            result === null ||
            (!result.error && offset + result.bytesConsumed > buffer.length);

        if (incomplete) {
            const discarded = buffer.length - offset
            if (discarded > MAX_RECOVERABLE_TAIL) {
                throw new Error(
                    `AOF looks corrupt at offset ${offset}: ${discarded} bytes cannot be parsed ` +
                    `(torn-tail limit is ${MAX_RECOVERABLE_TAIL}). Refusing to truncate.`
                );
            }
            const savedTo = saveDiscardedTail(buffer.subarray(offset), offset);
            fs.truncateSync(filePath, offset)
            console.warn(`Recovered incomplete AOF tail: discarded ${discarded} bytes after offset ${offset}, saved to ${savedTo}`);
            break;
        };
        if (result.error) {
            throw new Error(`AOF replay failed at offset ${offset}: ${result.error}`);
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
    if (syncTimer) {
        clearInterval(syncTimer);
        syncTimer = null
    }
    fs.fsyncSync(fileDescriptor)
    fs.closeSync(fileDescriptor)
    fileDescriptor = null
}

const createAofError = (message, cause) => {
    const error = new Error(message, { cause });
    error.code = "AOF_FAILURE";
    return error;
};


module.exports = { init, append, encode, close, replay }