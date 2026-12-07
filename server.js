const net = require("net");
const { parseResp, encodeResp } = require("./resp")
const commands = require("./commands/index");
const { init, append, replay, close: aofClose } = require("./persistence/aof");
const { registerWaiter, serveKey } = require("./waiter-manager");

const PORT = 6379
const sockets = new Set();
let shuttingDown = false;

const NIL_REPLY = { type: "nullArray", value: null };

const executeCommand = (args, isReplay = false) => {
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

    let response;

    try {
        response = command.handler(commandArgs);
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
    const commandName = args[0].toString("ascii").toUpperCase();
    const command = commands[commandName];
    if (!command || !command.wakes) return;
    const key = args[1].toString("utf8");
    serveKey(key, popForWaiter);
};

const server = net.createServer((socket) => {
    sockets.add(socket)
    let incomingBuffer = Buffer.alloc(0)
    let isProcessing = false;
    let isClosed = false;
    let currentWait = null;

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
                    let response = await executeCommand(parsedReqRes.args);

                    if (response.type === "block") {
                        response = await blockForPop(response);

                        if (isClosed) return;
                    }

                    if (response.type === "error") {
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
        isClosed = true
        if (currentWait) {
            currentWait.cancel();
            currentWait = null
        }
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
            process.exitCode = 1;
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
    init({ policy: "always" })
    replay(executeCommand)
    console.log(process.pid)
    server.listen(PORT, "0.0.0.0", () => {
        console.log("Listening to port 6379")
    })
}




module.exports = server