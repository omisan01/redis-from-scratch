const channels = new Map();

const CRLF = Buffer.from("\r\n");

const bulk = (value) => {
    const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
    return Buffer.concat([Buffer.from(`$${buf.length}\r\n`), buf, CRLF])
}

const messageFrame = (channel, payload) => {
    return Buffer.concat([Buffer.from("*3\r\n"), bulk("message"), bulk(channel), bulk(payload)])
}

const ackFrame = (kind, channel, count) => {
    return Buffer.concat([Buffer.from("*3\r\n"), bulk(kind), channel === null ? Buffer.from("$-1\r\n") : bulk(channel), Buffer.from(`:${count}\r\n`)])
}

const subscribe = (client, channel) => {
    let subscribers = channels.get(channel);
    if (!subscribers) {
        subscribers = new Set();
        channels.set(channel, subscribers)
    }
    subscribers.add(client)
    client.subscriptions.add(channel)
    return client.subscriptions.size
}

const unsubscribe = (client, channel) => {
    if (!client.subscriptions.has(channel)) {
        return client.subscriptions.size;
    }
    let subscribers = channels.get(channel);
    if (subscribers) {
        subscribers.delete(client);
        if (subscribers.size === 0) channels.delete(channel)
    }
    client.subscriptions.delete(channel);
    return client.subscriptions.size
}

const unsubscribeAll = (client) => {
    const subscriptions = [...client.subscriptions]
    for (const channel of subscriptions) {
        unsubscribe(client, channel)
    }
}

const publish = (channel, payload) => {
    const subscribers = channels.get(channel);
    if (!subscribers) return 0;
    const frame = messageFrame(channel, payload);
    const targets = [...subscribers];
    for (const client of targets) {
        client.write(frame)
    }
    return targets.length
}


module.exports = {
    subscribe,
    unsubscribe,
    unsubscribeAll,
    publish,
    ackFrame,
    channels
};