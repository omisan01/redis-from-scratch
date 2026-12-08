const { ackFrame, subscribe, unsubscribe, publish } = require("../pubsub");

const HANDLED = { type: "handled" }

module.exports = {
    SUBSCRIBE: {
        arity: [1, Infinity],
        write: false,
        handler: (args, client) => {
            for (const arg of args) {
                const channel = arg.toString();
                const count = subscribe(client, channel);
                client.write(ackFrame("subscribe", channel, count))
            }
            return HANDLED
        }
    },

    UNSUBSCRIBE: {
        arity: [0, Infinity],
        write: false,
        handler: (args, client) => {
            const targets = args.length > 0 ? args.map((arg) => arg.toString()) : [...client.subscriptions]
            if (targets.length === 0) {
                client.write(ackFrame("unsubscribe", null, 0))
                return HANDLED
            }

            for (const channel of targets) {
                const count = unsubscribe(client, channel);
                client.write(ackFrame("unsubscribe", channel, count));
            }
            return HANDLED
        }
    },

    PUBLISH: {
        arity: [2, 2],
        write: false,
        handler: (args) => ({
            type: "integer",
            value: publish(args[0].toString(), args[1])
        })

    }
}