const pingHandler = require("./ping");
const echoHandler = require("./echo");
const setHandler = require("./set")
const getHandler = require("./get")
const deleteHandler = require("./delete")
const existsHandler = require("./exists")
const keysHandler = require("./keys")
const dbSizeHandler = require("./dbsize")
const expireHandler = require("./expire")
const ttlHandler = require("./ttl")
const pttlHandler = require("./pttl")
const pexpireHandler = require("./pexpire")
const persistHandler = require("./persist")
const lpushHandler = require("./lpush")
const rpushHandler = require("./rpush")
const lpopHandler = require("./lpop")
const rpopHandler = require("./rpop")
const llenHandler = require("./llen")
const lrangeHandler = require("./lrange")
const blockingCommands = require("./blocking")
const pubSubCommands = require("./pubsub")

const store = require("../store");


const commands = {
    PING: {
        handler: pingHandler,
        arity: [0, 1]
    },
    ECHO: {
        handler: echoHandler,
        arity: [1, 1]
    },
    SET: {
        handler: setHandler,
        arity: [2, 4],
        write: true,
        toAOF: (args) => {
            if (args.length === 3) {
                return args
            }
            if (args.length === 5) {
                const key = args[1].toString("utf8")
                const entry = store.getValidEntry(key);

                if (!entry) {
                    return ["DEL", args[1]]
                }
                if (entry.expiresAt === null) {
                    throw new Error("Expected SET expiry but found no expiration");
                }

                return [
                    "SET",
                    args[1],
                    entry.value,
                    "PXAT",
                    String(entry.expiresAt)
                ]
            }
            throw new Error("Unsupported SET arguments for AOF serialization");
        }
    },
    GET: {
        handler: getHandler,
        arity: [1, 1]
    },
    DEL: {
        handler: deleteHandler,
        arity: [1, 1],
        write: true,
        toAOF: (args, response) => {
            if (response.value === 0) return null;
            return args
        }
    },
    EXISTS: {
        handler: existsHandler,
        arity: [1, 1]
    },
    KEYS: {
        handler: keysHandler,
        arity: [1, 1]
    },
    DBSIZE: {
        handler: dbSizeHandler,
        arity: [0, 0]
    },
    EXPIRE: {
        handler: expireHandler,
        arity: [2, 2],
        write: true,
        toAOF: (args, response) => {
            const key = args[1].toString("utf8");
            if (response.value === 0) return null;
            const entry = store.getValidEntry(key);

            if (!entry) {
                return ["DEL", args[1]]
            }
            if (entry.expiresAt === null) {
                throw new Error("Expected expiration after EXPIRE");
            }
            return [
                "PEXPIREAT",
                args[1],
                String(entry.expiresAt)
            ]
        }
    },
    TTL: {
        handler: ttlHandler,
        arity: [1, 1]
    },
    PTTL: {
        handler: pttlHandler,
        arity: [1, 1]
    },
    PEXPIRE: {
        handler: pexpireHandler,
        arity: [2, 2],
        write: true,
        toAOF: (args, response) => {
            const key = args[1].toString("utf8");
            if (response.value === 0) return null;
            const entry = store.getValidEntry(key);

            if (!entry) {
                return ["DEL", args[1]]
            }

            if (entry.expiresAt === null) {
                throw new Error("Expected expiration after PEXPIRE");
            }

            return [
                "PEXPIREAT",
                args[1],
                String(entry.expiresAt)
            ]
        }
    },
    PEXPIREAT: {
        arity: [2, 2],
        write: true,
        handler: (args) => {
            const key = args[0].toString("utf8")
            const timestampStr = args[1].toString("utf8");

            if (!/^\d+$/.test(timestampStr)) {
                return {
                    type: "error",
                    value: "Invalid timestamp"
                };
            }

            const timestamp = Number(timestampStr);

            if (!Number.isSafeInteger(timestamp)) {
                return {
                    type: "error",
                    value: "Invalid timestamp"
                };
            }
            const response = store.pexpireAt(key, timestamp);

            return {
                type: "integer",
                value: response
            }

        }
    },
    PERSIST: {
        handler: persistHandler,
        arity: [1, 1],
        write: true,
        toAOF: (args, response) => {
            if (response.value === 0) return null;
            return args
        }
    },
    LPUSH: {
        handler: lpushHandler,
        arity: [2, Infinity],
        write: true,
        wakes: true,

    },
    RPUSH: {
        handler: rpushHandler,
        arity: [2, Infinity],
        write: true,
        wakes: true,
    },
    LPOP: {
        handler: lpopHandler,
        arity: [1, 1],
        write: true,
    },
    RPOP: {
        handler: rpopHandler,
        arity: [1, 1],
        write: true,
    },
    LLEN: {
        handler: llenHandler,
        arity: [1, 1]
    },
    LRANGE: {
        handler: lrangeHandler,
        arity: [3, 3]
    },
    ...blockingCommands,
    ...pubSubCommands
}

module.exports = commands