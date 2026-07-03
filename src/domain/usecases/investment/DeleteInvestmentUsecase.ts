import { InvestmentRepositoryFirestore } from "@/infra/repositories/FirebaseInvestmentRepository";

export class DeleteInvestmentUsecase {
  constructor(private readonly repo: InvestmentRepositoryFirestore) {}

  async execute(investmentId: string): Promise<void> {
    await this.repo.delete(investmentId);
  }
}
