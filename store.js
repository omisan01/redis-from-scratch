const data = new Map();
const expiring = new Set()

const BUDGET_MS = 25;
const SAMPLE_SIZE = 20;
const REPEAT_THRESHOLD = 0.25;

const set = (key, value, expiry = null) => {
    let expiresAt = null;
    if (expiry) {
        if (expiry.unit === "ex") {
            expiresAt = Date.now() + expiry.value * 1000;
        } else if (expiry.unit === "px") {
            expiresAt = Date.now() + expiry.value;
        } else if (expiry.unit === "pxat") {
            expiresAt = expiry.value
        }
    }

    if (expiresAt !== null && Date.now() >= expiresAt) {
        del(key);
        return;
    }

    const valueObject = {
        type: "string",
        value,
        expiresAt: expiresAt
    }
    data.set(key, valueObject)
    if (expiresAt !== null) {
        expiring.add(key)
    } else {
        expiring.delete(key)
    };
}

const get = (key) => getValidEntry(key)


const del = (key) => {
    expiring.delete(key)
    return data.delete(key)
}

const exists = (key) => getValidEntry(key) !== null


const keys = () => {
    const validKeys = []
    for (const key of data.keys()) {
        if (getValidEntry(key)) {
            validKeys.push(key)
        }
    }
    return validKeys
}

const dbSize = () => {
    return data.size
}

const getValidEntry = (key) => {
    const entry = data.get(key);
    if (!entry) return null;

    if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
        del(key);
        return null
    }

    return entry
}

const setExpiryMS = (key, ms) => {
    const entry = getValidEntry(key);
    if (!entry) return 0;
    if (ms <= 0) {
        del(key);
        return 1
    };
    entry.expiresAt = Date.now() + ms;
    expiring.add(key)
    return 1
}

const expire = (key, seconds) => setExpiryMS(key, seconds * 1000)

const pexpire = (key, milliseconds) => setExpiryMS(key, milliseconds)

const pexpireAt = (key, timestamp) => {
    if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
        throw new Error("Invalid timestamp");
    }
    const entry = getValidEntry(key);
    if (!entry) return 0;
    if (timestamp <= Date.now()) {
        del(key)
        return 1
    }
    entry.expiresAt = timestamp;
    expiring.add(key)
    return 1

}

const pttl = (key) => {
    const validEntry = getValidEntry(key);
    if (!validEntry) return -2;
    if (validEntry.expiresAt === null) return -1;
    return validEntry.expiresAt - Date.now()
}

const ttl = (key) => {
    const ms = pttl(key);
    if (ms < 0) return ms;
    return Math.floor(ms / 1000)
}


const persist = (key) => {
    const validEntry = getValidEntry(key);
    if (!validEntry || validEntry.expiresAt === null) return 0;
    validEntry.expiresAt = null;
    expiring.delete(key)
    return 1
}

let iterator = expiring.values();

const activeExpireCycle = () => {
    const start = performance.now();

    while (true) {
        let sampled = 0;
        let expired = 0;
        for (let i = 0; i < SAMPLE_SIZE; i++) {
            const result = iterator.next();
            if (result.done) {
                iterator = expiring.values()
                break;
            }
            sampled++;

            if (getValidEntry(result.value) === null) expired++;
        }
        if (sampled === 0) break;
        if (expired / sampled <= REPEAT_THRESHOLD) break;
        if (performance.now() - start >= BUDGET_MS) break;
    }
    return performance.now() - start

}

const activeExpireTimer = setInterval(activeExpireCycle, 100)



activeExpireTimer.unref()
module.exports = {
    set, get, del, exists, keys, dbSize, getValidEntry, expire, ttl, persist, pexpire, pttl, getRawSize: () => data.size,
    getActiveExpireSize: () => expiring.size,
    activeExpireCycle, pexpireAt
}


