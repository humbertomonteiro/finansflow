import { Investment } from "@/domain/entities/investment/Investment";
import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";

export class CreateInvestmentUsecase {
  constructor(private readonly repo: InvestmentRepositoryFirestore) {}

  async execute(
    userId: string,
    transactionId: string,
    assetName: string,
    interestRate: number
  ): Promise<Investment> {
    const investment = Investment.create({
      userId,
      transactionId,
      assetName,
      interestRate,
    });
    await this.repo.save(investment);
    return investment;
  }
}
