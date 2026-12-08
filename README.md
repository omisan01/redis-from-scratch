# Mini Redis

A mini Redis server built from scratch in Node.js using the raw `net` module.

It uses the RESP protocol, allowing `redis-cli` and compatible Redis clients to communicate with it.

Built as a learning project to understand how an in-memory data store works internally, from TCP connections and protocol parsing to persistence, expiration, blocking operations and Pub/Sub.

## Running it

```bash
node server.js
redis-cli -p 6379
```

The server listens on port `6379`.

## Supported commands

| Area | Commands |
|---|---|
| Connection | `PING` |
| Strings and keys | `SET`, `GET`, `DEL`, `EXISTS`, `KEYS`, `DBSIZE` |
| Expiry | `EXPIRE`, `PEXPIRE`, `PEXPIREAT`, `TTL`, `PTTL`, `PERSIST` |
| Lists | `LPUSH`, `RPUSH`, `LPOP`, `RPOP`, `LLEN`, `LRANGE` |
| Blocking lists | `BLPOP`, `BRPOP` |
| Pub/Sub | `SUBSCRIBE`, `UNSUBSCRIBE`, `PUBLISH` |

`SET` supports `EX`, `PX` and `PXAT`.

## How it works

- **Protocol:** Uses Node.js TCP sockets and a RESP2 parser to handle incoming commands, partial packets and pipelined requests.
- **Storage:** Maintains a typed in-memory keyspace supporting strings and lists.
- **Expiration:** Implements lazy expiration and active background expiration.
- **Persistence:** Uses an Append-Only File (AOF) to record write commands and restore data after restart.
- **Lists:** Uses a deque for O(1) pushes and pops at both ends.
- **Blocking operations:** `BLPOP` and `BRPOP` use FIFO waiter queues, with timeout and disconnect handling.
- **Pub/Sub:** Maintains channel subscriptions and supports publishing messages to connected clients.
- **Backpressure:** Protects against slow subscribers by monitoring pending socket output and disconnecting clients that exceed configured limits.

## Benchmarks

Measured using `redis-benchmark` with 50,000 requests and 50 concurrent clients. AOF was enabled with the `everysec` policy.

Mini Redis ran natively on Windows, while real Redis ran inside Docker on the same machine.

### Pipeline depth 1

| Metric | Mini Redis | Real Redis |
|---|---:|---:|
| SET throughput | 6,601 req/s | 9,825 req/s |
| GET throughput | 9,212 req/s | 8,738 req/s |
| SET p50 / p99 | 5.98 / 27.97 ms | 4.46 / 11.02 ms |
| GET p50 / p99 | 4.36 / 15.54 ms | 4.70 / 16.50 ms |

### Pipeline depth 16

| Metric | Mini Redis | Real Redis |
|---|---:|---:|
| SET throughput | 16,534 req/s | 129,870 req/s |
| GET throughput | 34,388 req/s | 144,092 req/s |
| SET p50 / p99 | 44.4 / 136.7 ms | 5.4 / 14.6 ms |
| GET p50 / p99 | 19.3 / 46.2 ms | 4.9 / 12.2 ms |

Pipelining increased Mini Redis throughput by approximately 2.1x for SET and 4x for GET.

These are development-environment measurements, not production benchmarks. The implementations also ran in different environments, so the comparison is indicative rather than perfectly controlled.

AOF policy benchmarks for Mini Redis (always, everysec and no) are available separately in the benchmark folder.

## Limitations

- Transactions, replication, authentication and pattern subscriptions are not implemented.
- Performance under pipelined workloads is significantly lower than real Redis.
- Benchmark results are from individual runs and may vary.