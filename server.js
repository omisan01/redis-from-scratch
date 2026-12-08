const net = require("net");
const { parseResp, encodeResp } = require("./resp")
const commands = require("./commands/index");
const { init, append, replay, close: aofClose } = require("./persistence/aof");
const { registerWaiter, serveKey } = require("./waiter-manager");
const { unsubscribeAll } = require("./pubsub");

const PORT = 6379
const sockets = new Set();
let shuttingDown = false;
let nextClientId = 1;

const NIL_REPLY = { type: "nullArray", value: null };
const SUBSCRIBER_MODE_COMMANDS = new Set(["SUBSCRIBE", "UNSUBSCRIBE", "PING"])
const HARD_LIMIT_BYTES = 32 * 1024 * 1024;
const SOFT_LIMIT_BYTES = 8 * 1024 * 1024;
const SOFT_LIMIT_MS = 60 * 1000;

const executeCommand = (args, isReplay = false, client = null) => {
    if (args.length === 0) return {
        type: "error",
        value: "empty command"
    }
    const commandName = args[0].toString("ascii").toUpperCase();
    const command = commands[commandName]
    if (!command) {
        return {
            type: "error",
            value: `unknown command '${commandName}'`
        }
    }
    const commandArgs = args.slice(1);

    if (commandArgs.length < command.arity[0] || commandArgs.length > command.arity[1]) {
        return {
            type: "error",
            value: `wrong number of arguments for '${commandName.toLowerCase()}' command`
        }
    }

    if (client && client.subscriptions.size > 0 && !SUBSCRIBER_MODE_COMMANDS.has(commandName)) {
        return {
            type: "error",
            value: `Can't execute '${commandName.toLowerCase()}' : only SUBSCRIBE / UNSUBSCRIBE / PING are allowed`
        }
    }

    let response;

    try {
        response = command.handler(commandArgs, client);
    } catch (err) {
        if (err.code === "WRONGTYPE") {
            return {
                type: "error",
                value: err.message
            };
        }

        throw err;
    }

    if (response.type !== "error" && response.type !== "block" && command.write && !isReplay) {
        const aofArgs = command.toAOF
            ? command.toAOF(args, response)
            : args;

        if (aofArgs === undefined) {
            throw new Error(`AOF serialization failed for ${commandName}`);
        }

        if (aofArgs !== null) {
            append(aofArgs);
        }
    }


    return response
}

const popForWaiter = (key, side) => {
    const commandName = side === "left" ? "LPOP" : "RPOP";
    const response = executeCommand([
        Buffer.from(commandName),
        Buffer.from(key)
    ]);
    if (response.type === "error") {
        const err = new Error(response.value);

        if (response.value.startsWith("WRONGTYPE")) {
            err.code = "WRONGTYPE";
        }

        throw err;
    }
    return response.value;
};

const wakeWaiters = (args) => {
    try {
        const commandName = args[0].toString("ascii").toUpperCase();
        const command = commands[commandName];
        if (!command?.wakes) return;
        const key = args[1].toString();
        serveKey(key, popForWaiter);
    } catch (err) {
        console.error("Failed to wake blocked clients:", err);
    }
};

const server = net.createServer((socket) => {
    sockets.add(socket)
    let incomingBuffer = Buffer.alloc(0)
    let isProcessing = false;
    let isClosed = false;
    let currentWait = null;

    const dropClient = (reason, pending) => {
        console.warn(`Disconnecting slow client ${client.id}: ${reason} (${pending} bytes pending)`);
        isClosed = true;
        socket.destroy();
    }

    const client = {
        id: nextClientId++,
        subscriptions: new Set(),
        softLimitExceededAt: null,
        softLimitTimer: null,
        write: (buffer) => {
            if (socket.destroyed) return;
            socket.write(buffer)
            const pending = socket.writableLength;

            if (pending > HARD_LIMIT_BYTES) {
                dropClient("hard limit bytes exceeded", pending)
                return
            }

            if (pending > SOFT_LIMIT_BYTES) {
                const now = Date.now();
                if (client.softLimitExceededAt === null) {
                    client.softLimitExceededAt = now
                    client.softLimitTimer = setTimeout(() => {
                        const currentPending = socket.writableLength;

                        if (currentPending > SOFT_LIMIT_BYTES) {
                            dropClient("soft output limit exceeded for too long", currentPending);
                        } else {
                            client.softLimitExceededAt = null;
                            client.softLimitTimer = null;
                        }
                    }, SOFT_LIMIT_MS);
                    client.softLimitTimer.unref();
                }
            } else {
                client.softLimitExceededAt = null
                if (client.softLimitTimer) {
                    clearTimeout(client.softLimitTimer);
                    client.softLimitTimer = null;
                }
            }
        }
    }

    socket.on("data", (data) => {
        if (isClosed) return;
        incomingBuffer = Buffer.concat([incomingBuffer, data])

        if (isProcessing) return;

        processBuffer()
    })

    const blockForPop = async (block) => {
        for (const key of block.keys) {
            const value = popForWaiter(key, block.side);
            if (value !== null && value !== undefined) {
                return {
                    type: "array",
                    value: [Buffer.from(key), value]
                };
            }
        }

        const wait = registerWaiter(block);
        currentWait = wait;
        const result = await wait.promise;
        currentWait = null;

        if (isClosed || result === null) {
            return NIL_REPLY
        }

        return {
            type: "array",
            value: [Buffer.from(result[0]), result[1]]
        };

    }

    const processBuffer = async () => {
        if (isProcessing) return;
        isProcessing = true;
        try {
            while (true) {
                const parsedReqRes = parseResp(incomingBuffer)

                if (!parsedReqRes) break;

                if (parsedReqRes.error) {
                    sendError(`ERR ${parsedReqRes.error}`)
                    return;
                }

                incomingBuffer = incomingBuffer.subarray(parsedReqRes.bytesConsumed);

                try {
                    let response = executeCommand(parsedReqRes.args, false, client);

                    if (response.type === "block") {
                        response = await blockForPop(response);

                        if (isClosed) return;
                    }
                    if (response.type === "handled") {
                        // command already wrote its reply
                    } else if (response.type === "error") {
                        sendError(`ERR ${response.value}`, false)
                    } else {
                        sendSuccessfulResp(response)
                        wakeWaiters(parsedReqRes.args);
                    }

                } catch (e) {
                    if (e.code === "WRONGTYPE") {
                        sendError(e.message, false);
                        continue;
                    }
                    console.error("Command execution failed:", e);
                    if (e.code === "AOF_FAILURE") {
                        console.error("Fatal persistence failure. Shutting down.");
                        shutdown(1);
                        return;
                    }
                    sendError("ERR internal server error", false);
                }


            }
        } catch (err) {
            console.error("Handler error:", err.message);
        } finally {
            isProcessing = false
        }
    }

    const sendError = (error, closeSocket = true) => {
        const encoded = encodeResp("error", error);
        if (closeSocket) {
            isClosed = true
            socket.end(encoded)
        } else {
            socket.write(encoded)
        }
    }

    const sendSuccessfulResp = (resp) => {
        const encoded = encodeResp(resp.type, resp.value);
        socket.write(encoded)
    }


    socket.on("close", () => {
        if (client.softLimitTimer) {
            clearTimeout(client.softLimitTimer);
            client.softLimitTimer = null;
        }
        isClosed = true
        if (currentWait) {
            currentWait.cancel();
            currentWait = null
        }
        unsubscribeAll(client);
        sockets.delete(socket)
    })

    socket.on("error", (err) => {
        console.error("Socket error", err)
    })
})

const shutdown = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true
    const timer = setTimeout(() => {
        console.warn("Shutdown timed out. Forcing process exit.");
        process.exit(1);
    }, 5000);
    timer.unref();
    server.close(() => {
        try {
            aofClose();
            console.log("AOF synchronized and closed")
        } catch (err) {
            console.log("AOF shutdown failed", err)
            process.exitCode = exitCode;
        }
        clearTimeout(timer);
    })
    for (const socket of sockets) {
        socket.destroy()
    }
}

process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)

if (require.main === module) {
    init({ policy: "everysec" })
    replay(executeCommand)
    console.log(process.pid)
    server.listen(PORT, "0.0.0.0", () => {
        console.log("Listening to port 6379")
    })
}




module.exports = server