import { Queue } from "bullmq";
import { redis } from "../../../config/redis.js";

export const documentQueue = new Queue("document-ingestion", {
  connection: redis,
});

documentQueue.on("error", (err) => {
  console.error("[Queue] Document queue error:", err.message);
});
