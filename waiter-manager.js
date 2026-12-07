const blockedClients = new Map();

const removeWaiter = (waiter) => {
    for (const key of waiter.keys) {
        const queue = blockedClients.get(key);
        if (!queue) continue;
        const index = queue.indexOf(waiter);
        if (index !== -1) { queue.splice(index, 1) }
        if (queue.length === 0) blockedClients.delete(key)
    }
    if (waiter.timer) {
        clearTimeout(waiter.timer);
        waiter.timer = null;
    }
}

const settleWaiter = (waiter, result) => {
    if (waiter.done) return false;
    waiter.done = true;
    removeWaiter(waiter);
    waiter.resolve(result)
    return true
}

const registerWaiter = ({ keys, side, timeoutMs }) => {
    const waiter = {
        keys: [...new Set(keys)],
        side,
        done: false,
        timer: null,
        resolve: null
    }
    const promise = new Promise((resolve) => {
        waiter.resolve = resolve
    })
    for (const key of waiter.keys) {
        if (!blockedClients.has(key)) blockedClients.set(key, []);
        blockedClients.get(key).push(waiter);
    }
    if (timeoutMs > 0) {
        waiter.timer = setTimeout(() => settleWaiter(waiter, null), timeoutMs)
        waiter.timer.unref()
    }
    return { promise, cancel: () => settleWaiter(waiter, null) }
}

const serveKey = (key, popFn) => {
    let queue;
    while ((queue = blockedClients.get(key)) && queue.length > 0) {
        const waiter = queue[0];
        const value = popFn(key, waiter.side);
        if (value === null) break;
        if (!settleWaiter(waiter, [key, value])) break;
    }
};
module.exports = {
    registerWaiter,
    blockedClients, serveKey
};
