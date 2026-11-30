const fs = require("fs");
const path = require("path")
const { encodeResp } = require("../resp")

const DATA_DIR = path.resolve(__dirname, "../data")

const AOF_PATH = path.join(DATA_DIR, "appendonly.aof")

fs.mkdirSync(DATA_DIR, { recursive: true })

const appendToAOF = async (data) => {
    await fs.promises.appendFile(AOF_PATH, data)
}

const encode = (args) => {
    return encodeResp("array", args)
}

module.exports = { appendToAOF, encode }