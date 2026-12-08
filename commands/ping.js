const { encodeResp } = require("../resp")

const pingHandler = (commandArgs, client) => {
    if (client && client.subscriptions.size > 0) {
        const response = ["pong", commandArgs.length === 0 ? "" : commandArgs[0]]
        client.write(encodeResp("array", response))
        return { type: "handled" }
    }
    if (commandArgs.length === 0) {
        return {
            type: "simpleString",
            value: "PONG"
        }
    }
    return {
        type: "bulkString",
        value: commandArgs[0]
    }
}

module.exports = pingHandler