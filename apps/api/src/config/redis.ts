import { Redis } from "ioredis";

const redisUrl = process.env.REDIS_URL;

export const redis = redisUrl
  ? new Redis(redisUrl, {
      maxRetriesPerRequest: null,
      ...(redisUrl.startsWith("rediss://") ? { tls: {} } : {}),
    })
    : new Redis({
        host: process.env.REDIS_HOST ?? "localhost",
        port: Number(process.env.REDIS_PORT) || 6379,
        maxRetriesPerRequest: null,
      });

redis.on("error", (err) => {
  console.error("[Redis] Connection error:", err.message);
});