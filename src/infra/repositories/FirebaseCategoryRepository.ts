import { stripUndefinedDeep } from "@/utils/firestoreData";
import { IRepository } from "@/domain/interfaces/repository/repository";
import { Category } from "@/domain/entities/category/Category";
import { ICategory } from "@/domain/interfaces/category/ICategory";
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
} from "firebase/firestore";

export class CategoryRepositoryFirestore implements IRepository<Category> {
  readonly collectionName = "categorys";
  private collection = this.collectionName;

  serialize(category: Category): unknown {
    return stripUndefinedDeep(category.toJSON());
  }

  async save(category: Category): Promise<Category> {
    const docRef = doc(db, this.collection, category.id);
    await setDoc(docRef, this.serialize(category) as Record<string, unknown>);
    return category;
  }

  async findAll(): Promise<Category[]> {
    const snapshot = await getDocs(collection(db, this.collection));
    return snapshot.docs.map((d) => Category.fromData(d.data() as ICategory));
  }

  async findById(id: string): Promise<Category | null> {
    const docRef = doc(db, this.collection, id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    return Category.fromData(docSnap.data() as ICategory);
  }

  async update(id: string, category: Partial<Category>): Promise<Category> {
    const docRef = doc(db, this.collection, id);
    const data = category.toJSON ? category.toJSON() : category;
    await setDoc(docRef, data, { merge: true });
    const updated = await this.findById(id);
    if (!updated) throw new Error("Category not found after update");
    return updated;
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.collection, id);
    await deleteDoc(docRef);
  }

  async findByEmail(): Promise<Category | null> {
    return null; // não aplicável para categorias
  }

  /** Retorna categorias padrão do sistema (campo default == true no Firestore) */
  async findCategoriesDefault(): Promise<Category[]> {
    const q = query(
      collection(db, this.collection),
      where("default", "==", true),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => Category.fromData(d.data() as ICategory));
  }

  async findByUserId(userId: string): Promise<Category[]> {
    const q = query(
      collection(db, this.collection),
      where("userId", "==", userId),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => Category.fromData(d.data() as ICategory));
  }
}
