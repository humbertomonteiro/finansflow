import { IInvestment } from "../../interfaces/investment/IInvestment";
import { generateUID } from "../../../utils/GenerateUid";

export class Investment implements IInvestment {
  public readonly id: string;
  public readonly userId: string;
  public readonly transactionId: string;
  public readonly assetName: string;
  public readonly interestRate: number;
  public readonly updatedAt: Date;

  private constructor(props: IInvestment) {
    this.id = props.id;
    this.userId = props.userId;
    this.transactionId = props.transactionId;
    this.assetName = props.assetName;
    this.interestRate = props.interestRate;
    this.updatedAt = props.updatedAt;
  }

  static create(props: Omit<IInvestment, "id" | "updatedAt">): Investment {
    if (!props.userId) throw new Error("userId é obrigatório");
    if (!props.transactionId) throw new Error("transactionId é obrigatório");
    if (!props.assetName || props.assetName.trim().length < 2)
      throw new Error("Nome do ativo deve ter ao menos 2 caracteres");
    if (!Number.isFinite(props.interestRate) || props.interestRate < 0)
      throw new Error("Taxa de juros não pode ser negativa");

    return new Investment({
      id: generateUID(),
      ...props,
      assetName: props.assetName.trim(),
      updatedAt: new Date(),
    });
  }

  static fromData(data: IInvestment): Investment {
    return new Investment({
      id: data.id,
      userId: data.userId,
      transactionId: data.transactionId,
      assetName: data.assetName,
      interestRate: data.interestRate,
      updatedAt:
        data.updatedAt instanceof Date
          ? data.updatedAt
          : new Date(data.updatedAt),
    });
  }

  update(
    props: Partial<Omit<IInvestment, "id" | "userId" | "transactionId">>
  ): Investment {
    if (
      props.assetName !== undefined &&
      props.assetName.trim().length < 2
    )
      throw new Error("Nome do ativo deve ter ao menos 2 caracteres");
    if (
      props.interestRate !== undefined &&
      (!Number.isFinite(props.interestRate) || props.interestRate < 0)
    )
      throw new Error("Taxa de juros não pode ser negativa");

    return new Investment({
      id: this.id,
      userId: this.userId,
      transactionId: this.transactionId,
      assetName: props.assetName?.trim() ?? this.assetName,
      interestRate: props.interestRate ?? this.interestRate,
      updatedAt: new Date(),
    });
  }

  toJSON(): IInvestment {
    return {
      id: this.id,
      userId: this.userId,
      transactionId: this.transactionId,
      assetName: this.assetName,
      interestRate: this.interestRate,
      updatedAt: this.updatedAt,
    };
  }
}
