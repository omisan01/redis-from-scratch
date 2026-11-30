
const fs = require("fs");
const path = require("path");
const { appendToAOF, encode } = require("./persistence/aof");

const AOF_PATH = path.join(__dirname, "data", "appendonly.aof");

const test = async () => {
    fs.writeFileSync(AOF_PATH, "");
    const command1 = encode(["SET", "user", "Omkar"]);
    const command2 = encode(["SET", "city", "Mumbai"]);
    await appendToAOF(command1);
    await appendToAOF(command2);
    const content = fs.readFileSync(AOF_PATH);
    console.log("AOF contents:\n", content.toString());
};

test().catch(console.error);
