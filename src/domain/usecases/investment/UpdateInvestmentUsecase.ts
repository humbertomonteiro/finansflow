import { Investment } from "@/domain/entities/investment/Investment";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { assertOwnership } from "../shared/ownership";

export class UpdateInvestmentUsecase {
  constructor(private readonly repo: IRepository<Investment>) {}

  async execute(
    userId: string,
    investmentId: string,
    props: { assetName?: string; interestRate?: number }
  ): Promise<Investment> {
    const existing = await this.repo.findById(investmentId);
    if (!existing) throw new Error("Investimento não encontrado");
    assertOwnership(existing.userId, userId, false, "Investimento");

    const updated = existing.update(props);
    await this.repo.update(investmentId, updated);
    return updated;
  }
}
