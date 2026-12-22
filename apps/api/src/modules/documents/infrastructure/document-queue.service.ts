import { documentQueue } from "./document.queue.js";
import { wakeWorker } from "../../shared/workerWakeup.js";

export class DocumentQueueService {
  async enqueue(documentId: string) {
    await documentQueue.add("ingest-document", {
      documentId,
    });
    wakeWorker();
  }
}
