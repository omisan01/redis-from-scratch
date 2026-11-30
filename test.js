const {
    set,
    getRawSize,
    getActiveExpireSize
} = require("./store");

const TOTAL_KEYS = 100000;
const TTL = 1000;

console.time("Insertion");

for (let i = 0; i < TOTAL_KEYS; i++) {
    set(`key${i}`, Buffer.from("value"), {
        unit: "px",
        value: TTL
    });
}

console.timeEnd("Insertion");

console.log("Initial Map size:", getRawSize());
console.log("Initial expiring keys:", getActiveExpireSize());

const start = performance.now();

const monitor = setInterval(() => {
    const rawSize = getRawSize();
    const expiringSize = getActiveExpireSize();
    const elapsed = performance.now() - start;

    console.log(
        `Elapsed: ${elapsed.toFixed(0)}ms | ` +
        `Map: ${rawSize} | ` +
        `Expiring: ${expiringSize}`
    );

    if (rawSize === 0) {
        console.log("All keys removed!");
        console.log(`Total expiration time: ${elapsed.toFixed(2)}ms`);
        clearInterval(monitor);
    }
}, 250);
