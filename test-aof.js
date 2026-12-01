const fs = require("fs");
const path = require("path");
const aof = require("./persistence/aof");

const TEST_AOF_PATH = path.join(__dirname, "data", "test-appendonly.aof");

const run = () => {
    try {
        // 1. Verify append before init throws
        try {
            aof.append(["SET", "user", "Omkar"]);
        } catch (err) {
            console.log("Before init:", err.message);
        }

        // 2. Initialize with a separate test file
        aof.init(TEST_AOF_PATH);

        // 3. Append commands
        aof.append(["SET", "user", "Omkar"]);
        aof.append(["SET", "city", "Mumbai"]);

        // 4. Close descriptor
        aof.close();

        // 5. Read and verify file
        const content = fs.readFileSync(TEST_AOF_PATH, "utf8");
        console.log("\nAOF contents:\n");
        console.log(content);

        // 6. Verify append after close throws
        try {
            aof.append(["SET", "test", "value"]);
        } catch (err) {
            console.log("After close:", err.message);
        }

    } catch (err) {
        console.error("Test failed:", err);
    }
};

run();