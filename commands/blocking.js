const parseTimeout = (buffer) => {
    const text = buffer.toString().trim();
    const seconds = Number(text);
    if (text === "" || !Number.isFinite(seconds)) {
        return { error: "timeout is not a float or out of range" };
    }
    if (seconds < 0) {
        return { error: "timeout is negative" };
    }
    return { ms: Math.ceil(seconds * 1000) };
};

const makeBlockingPop = (side) => ({
    arity: [2, Infinity],
    write: false,
    handler: (args) => {
        const parsed = parseTimeout(args[args.length - 1]);
        if (parsed.error) return { type: "error", value: parsed.error };

        return {
            type: "block",
            keys: args.slice(0, -1).map((key) => key.toString("utf8")),
            side,
            timeoutMs: parsed.ms
        };
    }
});

module.exports = {
    BLPOP: makeBlockingPop("left"),
    BRPOP: makeBlockingPop("right")
};
