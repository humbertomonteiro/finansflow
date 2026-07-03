import { Investment } from "@/domain/entities/investment/Investment";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";

export class UpdateInvestmentUsecase {
  constructor(private readonly repo: InvestmentRepositoryFirestore) {}

  async execute(
    investmentId: string,
    props: { assetName?: string; interestRate?: number }
  ): Promise<Investment> {
    const existing = await this.repo.findById(investmentId);
    if (!existing) throw new Error("Investimento não encontrado");

    const updated = existing.update(props);
    await this.repo.update(investmentId, updated);
    return updated;
  }
}
