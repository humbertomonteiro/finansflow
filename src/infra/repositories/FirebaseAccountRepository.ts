import { stripUndefinedDeep } from "@/utils/firestoreData";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { Account } from "@/domain/entities/account/Account";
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

export class AccountRepositoryFirestore implements IRepository<Account> {
  readonly collectionName = "accounts";
  private collection = this.collectionName;

  serialize(account: Account): unknown {
    return stripUndefinedDeep({
      ...account.toJSON(),
      updatedAt: Timestamp.fromDate(account.updatedAt),
    });
  }

  deserialize(data: unknown): Account {
    return this.mapToAccount(data as DocumentData);
  }

  async save(account: Account): Promise<Account> {
    const docRef = doc(db, this.collection, account.id);
    await setDoc(docRef, this.serialize(account) as Record<string, unknown>);

    return account;
  }

  async findAll(): Promise<Account[]> {
    const snapshot = await getDocs(collection(db, this.collection));
    return snapshot.docs.map((doc) => this.mapToAccount(doc.data()));
  }

  async findById(id: string): Promise<Account | null> {
    const docRef = doc(db, this.collection, id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    return this.mapToAccount(docSnap.data());
  }

  async update(id: string, account: Partial<Account>): Promise<Account> {
    const docRef = doc(db, this.collection, id);
    const updateData = account.toJSON ? account.toJSON() : account;
    // Criar um novo objeto para evitar modificar propriedades readonly
    const firestoreData = {
      ...updateData,
      updatedAt:
        updateData.updatedAt instanceof Date
          ? Timestamp.fromDate(updateData.updatedAt)
          : updateData.updatedAt,
    };
    await setDoc(docRef, firestoreData, { merge: true });
    const updatedDoc = await this.findById(id);
    if (!updatedDoc) throw new Error("Account not found");

    return updatedDoc;
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.collection, id);
    await deleteDoc(docRef);
  }

  async findByUserId(userId: string): Promise<Account[]> {
    const q = query(
      collection(db, this.collection),
      where("userId", "==", userId)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => {
      const data = doc.data();
      return Account.fromData({
        id: data.id,
        userId: data.userId,
        name: data.name,
        balance: data.balance,
        transactionsIds: data.transactionsIds || [],
        updatedAt:
          data.updatedAt instanceof Timestamp
            ? data.updatedAt.toDate()
            : new Date(data.updatedAt),
      });
    });
  }

  private mapToAccount(data: DocumentData): Account {
    // `userId` precisa sobreviver à leitura: sem ele, a escrita
    // seguinte da conta vai sem dono e as regras owner-only negam
    // o lote inteiro ("Missing or insufficient permissions").
    return Account.fromData({
      id: data.id,
      userId: data.userId,
      name: data.name,
      balance: data.balance || 0,
      transactionsIds: data.transactionsIds || [],
      updatedAt:
        data.updatedAt instanceof Timestamp
          ? data.updatedAt.toDate()
          : new Date(data.updatedAt),
    });
  }
}
