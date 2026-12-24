import type { FastifyReply, FastifyRequest } from "fastify";

import { askQuestionSchema, streamQuestionSchema } from "./chat.schema.js";

import {
  createChatSessionRepository,
  createGenerateAnswerUseCase,
  createGenerateStreamingAnswerUseCase,
  createChatSessionUseCase,
  createGetChatHistoryUseCase,
} from "../infrastructure/chat.factory.js";

export const chatController = {
  async listSessions(request: FastifyRequest, reply: FastifyReply) {
    try {
      const sessionRepository = createChatSessionRepository();
      const sessions = await sessionRepository.findByUserId(
        request.user.userId,
      );
      return reply.send(sessions);
    } catch {
      return reply.status(500).send({
        message: "Internal Server Error",
      });
    }
  },

  async createSession(request: FastifyRequest, reply: FastifyReply) {
    try {
      const createSessionUseCase = createChatSessionUseCase();
      const session = await createSessionUseCase.execute(request.user.userId);
      return reply.send(session);
    } catch (error) {
      if (error instanceof Error) {
        return reply.status(400).send({
          message: error.message,
        });
      }
      return reply.status(500).send({
        message: "Internal Server Error",
      });
    }
  },

  async getMessages(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { id } = request.params as { id: string };
      const sessionRepository = createChatSessionRepository();
      const session = await sessionRepository.findById(id);

      if (!session) {
        return reply.status(404).send({
          message: "Chat session not found",
        });
      }

      if (session.userId !== request.user.userId) {
        return reply.status(403).send({
          message: "Forbidden",
        });
      }

      const getChatHistory = createGetChatHistoryUseCase();
      const messages = await getChatHistory.execute(id);
      return reply.send(messages);
    } catch {
      return reply.status(500).send({
        message: "Internal Server Error",
      });
    }
  },
  async ask(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = askQuestionSchema.parse(request.body);

      const sessionRepository = createChatSessionRepository();
      const session = await sessionRepository.findById(body.sessionId);

      if (!session) {
        return reply.status(404).send({
          message: "Chat session not found",
        });
      }

      if (session.userId !== request.user.userId) {
        return reply.status(403).send({
          message: "Forbidden",
        });
      }

      const generateAnswer = createGenerateAnswerUseCase();

      const response = await generateAnswer.execute({
        question: body.question,
        sessionId: body.sessionId,
        userId: request.user.userId,
        requestId: request.id,
        shouldGenerateTitle: session.title === null,
      });

      return reply.send(response);
    } catch (error) {
      if (error instanceof Error) {
        return reply.status(400).send({
          message: error.message,
        });
      }

      return reply.status(500).send({
        message: "Internal Server Error",
      });
    }
  },

  async stream(request: FastifyRequest, reply: FastifyReply) {
    let body: { question: string; sessionId: string };
    try {
      body = streamQuestionSchema.parse(request.body);
    } catch (error) {
      if (error instanceof Error) {
        return reply.status(400).send({ message: error.message });
      }
      return reply.status(400).send({ message: "Invalid request body" });
    }

    const sessionRepository = createChatSessionRepository();
    const session = await sessionRepository.findById(body.sessionId);

    if (!session) {
      return reply.status(404).send({
        message: "Chat session not found",
      });
    }

    if (session.userId !== request.user.userId) {
      return reply.status(403).send({
        message: "Forbidden",
      });
    }

    const rawHeaders: Record<string, string | string[] | number> = {};
    for (const [key, value] of Object.entries(reply.getHeaders())) {
      if (value !== undefined) {
        rawHeaders[key] = value;
      }
    }

    reply.hijack();
    reply.raw.writeHead(200, {
      ...rawHeaders,
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    const generateStreamingAnswer = createGenerateStreamingAnswerUseCase();

    try {
      for await (const event of generateStreamingAnswer.execute({
        question: body.question,
        userId: request.user.userId,
        sessionId: body.sessionId,
        requestId: request.id,
        shouldGenerateTitle: session.title === null,
      })) {
        if (reply.raw.destroyed) {
          break;
        }
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (error) {
      if (!reply.raw.destroyed) {
        const message =
          error instanceof Error ? error.message : "Streaming error";
        reply.raw.write(
          `data: ${JSON.stringify({ type: "error", message })}\n\n`,
        );
      }
    } finally {
      if (!reply.raw.destroyed) {
        reply.raw.end();
      }
    }
  },
};
