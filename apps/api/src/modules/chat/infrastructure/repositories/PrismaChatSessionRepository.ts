import { prisma } from "../../../../config/database.js";

export class PrismaChatSessionRepository {
  async create(userId: string) {
    return prisma.chatSession.create({
      data: {
        userId,
      },
    });
  }

  async findById(id: string) {
    return prisma.chatSession.findUnique({
      where: {
        id,
      },
    });
  }

  async findByUserId(userId: string) {
    return prisma.chatSession.findMany({
      where: {
        userId,
      },
      orderBy: {
        updatedAt: "desc",
      },
    });
  }

  async setTitleIfUnset(id: string, title: string): Promise<boolean> {
    const result = await prisma.chatSession.updateMany({
      where: {
        id,
        title: null,
      },
      data: {
        title,
      },
    });

    return result.count > 0;
  }
}