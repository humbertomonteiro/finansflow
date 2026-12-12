import { IRepository } from "../../interfaces/repository/repository";
import { Goal } from "../../entities/goal/Goal";
import { assertOwnership } from "../shared/ownership";

export class DeleteGoalUsecase {
  constructor(private readonly goalRepository: IRepository<Goal>) {}

  async execute(userId: string, goalId: string): Promise<void> {
    const existing = await this.goalRepository.findById(goalId);
    if (!existing) throw new Error("Meta não encontrada.");
    assertOwnership(existing.userId, userId, false, "Meta");

    await this.goalRepository.delete(goalId);
  }
}
