import { IUser } from "../../interfaces/user/IUser";

import {
  InvalidNameError,
  InvalidEmailError,
} from "../../../errors/user/UserErrors";

/**
 * Perfil do usuário no Firestore.
 *
 * A credencial (senha) NÃO faz parte desta entidade: quem guarda e valida
 * a senha é o Firebase Auth. Antes, um hash bcrypt era duplicado aqui e
 * persistido no Firestore, o que expunha os hashes de todos os usuários
 * (auditoria S1). Documentos antigos podem ainda conter o campo
 * `password`; ele é ignorado na leitura e deve ser removido com o script
 * `scripts/remove-password-fields.mjs`.
 */
export class User implements IUser {
  public readonly id: string;
  public readonly name: string;
  public readonly email: string;
  public readonly accountsIds: string[];
  public readonly categoriesIds: string[];

  private constructor(props: IUser) {
    this.id = props.id;
    this.name = props.name;
    this.email = props.email;
    this.accountsIds = props.accountsIds;
    this.categoriesIds = props.categoriesIds;
  }

  /**
   * Cria o perfil com id = UID do Firebase Auth (S3+S5): o documento
   * vive em `users/{uid}` e o UID é a chave de propriedade de todos
   * os dados do usuário. O id nunca é gerado localmente.
   */
  static create(props: IUser): User {
    if (!props.id?.trim()) {
      throw new InvalidNameError("User id (Firebase Auth UID) is required");
    }
    User.validate(props);

    return new User({ ...props });
  }

  static fromData(data: IUser): User {
    User.validate({
      name: data.name,
      email: data.email,
    });

    return new User({
      id: data.id,
      name: data.name,
      email: data.email,
      accountsIds: data.accountsIds || [],
      categoriesIds: data.categoriesIds || [],
    });
  }

  update(props: Partial<Omit<IUser, "id">>): User {
    const mergedProps = {
      name: props.name ?? this.name,
      email: props.email ?? this.email,
      accountsIds: props.accountsIds ?? this.accountsIds,
      categoriesIds: props.categoriesIds ?? this.categoriesIds,
    };

    User.validate(mergedProps);

    return new User({
      id: this.id,
      ...mergedProps,
    });
  }

  private static validate(props: { name: string; email: string }): void {
    if (!props.name.trim()) throw new InvalidNameError("Name is required");
    if (props.name.length < 3)
      throw new InvalidNameError("Name must be at least 3 characters long");
    if (!props.email.trim()) throw new InvalidEmailError("Email is required");
    if (!props.email.includes("@"))
      throw new InvalidEmailError("Invalid email format, must contain @");
  }

  addAccount(accountId: string): User {
    if (this.accountsIds.includes(accountId)) return this;
    return new User({
      id: this.id,
      name: this.name,
      email: this.email,
      accountsIds: [...this.accountsIds, accountId],
      categoriesIds: this.categoriesIds,
    });
  }

  removeAccount(accountId: string): User {
    if (!this.accountsIds.includes(accountId)) return this;
    return new User({
      id: this.id,
      name: this.name,
      email: this.email,
      accountsIds: this.accountsIds.filter((id) => id !== accountId),
      categoriesIds: this.categoriesIds,
    });
  }

  addCategory(categoryId: string): User {
    if (this.categoriesIds.includes(categoryId)) return this;
    return new User({
      id: this.id,
      name: this.name,
      email: this.email,
      accountsIds: this.accountsIds,
      categoriesIds: [...this.categoriesIds, categoryId],
    });
  }

  removeCategory(categoryId: string): User {
    if (!this.categoriesIds.includes(categoryId)) return this;
    return new User({
      id: this.id,
      name: this.name,
      email: this.email,
      accountsIds: this.accountsIds,
      categoriesIds: this.categoriesIds.filter((id) => id !== categoryId),
    });
  }

  toJSON(): IUser {
    return {
      id: this.id,
      name: this.name,
      email: this.email,
      accountsIds: this.accountsIds,
      categoriesIds: this.categoriesIds,
    };
  }
}
