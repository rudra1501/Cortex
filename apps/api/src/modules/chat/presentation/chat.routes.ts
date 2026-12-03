import type { FastifyInstance } from "fastify";

import { chatController } from "./chat.controller.js";

export default async function chatRoutes(
  app: FastifyInstance,
) {
  app.post(
    "/",
    {
      preHandler: [app.authenticate],
    },
    chatController.ask,
  );

  app.get(
    "/sessions",
    {
      preHandler: [app.authenticate],
    },
    chatController.listSessions,
  );

  app.post(
    "/sessions",
    {
      preHandler: [app.authenticate],
    },
    chatController.createSession,
  );

  app.get(
    "/sessions/:id/messages",
    {
      preHandler: [app.authenticate],
    },
    chatController.getMessages,
  );

  app.post(
    "/stream",
    {
      preHandler: [app.authenticate],
    },
    chatController.stream,
  );
}