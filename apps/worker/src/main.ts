import Fastify from "fastify";
import "dotenv/config";
import { documentWorker } from "./workers/document.worker.js";
import { prisma } from "./infrastructure/prisma.js";
import { redis } from "./config/redis.js";

const app = Fastify({
  logger: true,
});

app.get("/health", async () => {
  return {
    status: "worker ok",
  };
});

const start = async () => {
  try {
    const port = Number(process.env.PORT) || 3002;
    await app.listen({
      port,
      host: "0.0.0.0",
    });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  app.log.info(`Received ${signal}, shutting down worker gracefully`);
  try {
    await documentWorker.close();
    await app.close();
    await redis.quit();
    await prisma.$disconnect();
    process.exit(0);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

start();