import { stripUndefinedDeep } from "@/utils/firestoreData";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { Investment } from "@/domain/entities/investment/Investment";
import { db } from "../services/firebaseConfig";
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  getDocs,
  collection,
  query,
  where,
  Timestamp,
  type DocumentData,
} from "firebase/firestore";

export class InvestmentRepositoryFirestore implements IRepository<Investment> {
  readonly collectionName = "investments";
  private collection = this.collectionName;

  serialize(investment: Investment): unknown {
    return stripUndefinedDeep({
      ...investment.toJSON(),
      updatedAt: Timestamp.fromDate(investment.updatedAt),
    });
  }

  async save(investment: Investment): Promise<Investment> {
    const docRef = doc(db, this.collection, investment.id);
    await setDoc(docRef, this.serialize(investment) as Record<string, unknown>);
    return investment;
  }

  async findAll(): Promise<Investment[]> {
    const snapshot = await getDocs(collection(db, this.collection));
    return snapshot.docs.map((d) => this.mapToInvestment(d.data()));
  }

  async findById(id: string): Promise<Investment | null> {
    const docRef = doc(db, this.collection, id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    return this.mapToInvestment(docSnap.data());
  }

  async update(id: string, investment: Investment): Promise<Investment> {
    const docRef = doc(db, this.collection, id);
    const data = investment.toJSON();
    await setDoc(
      docRef,
      {
        ...data,
        updatedAt: Timestamp.fromDate(data.updatedAt),
      },
      { merge: true }
    );
    const updated = await this.findById(id);
    if (!updated) throw new Error("Investment not found after update");
    return updated;
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.collection, id);
    await deleteDoc(docRef);
  }

  async findByUserId(userId: string): Promise<Investment[]> {
    const q = query(
      collection(db, this.collection),
      where("userId", "==", userId)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => this.mapToInvestment(d.data()));
  }

  private mapToInvestment(data: DocumentData): Investment {
    return Investment.fromData({
      id: data.id,
      userId: data.userId,
      transactionId: data.transactionId,
      assetName: data.assetName,
      interestRate: data.interestRate,
      updatedAt:
        data.updatedAt instanceof Timestamp
          ? data.updatedAt.toDate()
          : new Date(data.updatedAt),
    });
  }
}
