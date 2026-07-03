export interface IInvestment {
  id: string;
  userId: string;
  transactionId: string;
  assetName: string;
  interestRate: number;
  updatedAt: Date;
}
