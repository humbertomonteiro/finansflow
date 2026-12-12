import { Goal } from "../../entities/goal/Goal";
import { IRepository } from "../../interfaces/repository/repository";
import { assertOwnership } from "../shared/ownership";

export class UpdateGoalUsecase {
  constructor(private readonly goalRepository: IRepository<Goal>) {}

  async execute(
    userId: string,
    goalId: string,
    monthlyLimit: number
  ): Promise<Goal> {
    const existing = await this.goalRepository.findById(goalId);
    if (!existing) throw new Error("Meta não encontrada.");
    assertOwnership(existing.userId, userId, false, "Meta");

    const updated = existing.update({ monthlyLimit });
    return await this.goalRepository.update(goalId, updated);
  }
}
