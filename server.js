const net = require("net");
const { parseResp, encodeResp } = require("./resp")
const commands = require("./commands/index");
const { init, append, replay, close: aofClose } = require("./persistence/aof");

const PORT = 6379
const sockets = new Set();
let shuttingDown = false;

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

    const response = command.handler(commandArgs)

    if (response.type !== "error" && command.write && !isReplay) {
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

const server = net.createServer((socket) => {
    sockets.add(socket)
    let incomingBuffer = Buffer.alloc(0)
    let isProcessing = false;
    let isClosed = false;

    socket.on("data", (data) => {
        if (isClosed) return;
        incomingBuffer = Buffer.concat([incomingBuffer, data])

        if (isProcessing) return;

        processBuffer()
    })

    const processBuffer = () => {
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
                    const response = executeCommand(parsedReqRes.args);

                    if (response.type === "error") {
                        sendError(`ERR ${response.value}`, false)
                    } else {
                        sendSuccessfulResp(response)
                    }

                } catch (e) {
                    console.error("Command execution failed:", e);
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
        sockets.delete(socket)
    })

    socket.on("error", (err) => {
        console.error("Socket error", err)
    })
})

const shutdown = () => {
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
            process.exitCode = 0;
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