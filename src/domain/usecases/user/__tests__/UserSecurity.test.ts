import { describe, expect, it } from "vitest";
import { User } from "@/domain/entities/user/User";
import { IUser } from "@/domain/interfaces/user/IUser";
import { InMemoryRepository } from "@/infra/repositories/InMemoryRepository";
import { CreateUserUseCase } from "../CreateUserUseCase";

describe("S1: nenhuma senha é persistida no perfil do usuário", () => {
  it("User.create/toJSON não carrega campo de senha", () => {
    const user = User.create({
      id: "uid-humberto",
      name: "Humberto Teste",
      email: "humberto@example.com",
      accountsIds: [],
      categoriesIds: [],
    });

    expect(user.toJSON()).not.toHaveProperty("password");
    expect(Object.keys(user.toJSON())).toEqual(
      expect.not.arrayContaining(["password"])
    );
  });

  it("documento legado com hash gravado é lido sem reexpor a senha", () => {
    const legacyDoc = {
      id: "user-1",
      name: "Usuário Legado",
      email: "legado@example.com",
      accountsIds: ["acc-1"],
      categoriesIds: [],
      // Hash antigo gravado antes da correção S1: deve ser ignorado.
      password: "$2a$10$hashantigo",
    } as IUser & { password: string };

    const user = User.fromData(legacyDoc);

    expect(user.toJSON()).not.toHaveProperty("password");
    expect(user.accountsIds).toEqual(["acc-1"]);
  });
});

describe("S2: cadastro não varre a coleção de usuários", () => {
  it("CreateUserUseCase salva sem chamar findAll", async () => {
    class CountingRepository extends InMemoryRepository<IUser> {
      findAllCalls = 0;
      override async findAll(): Promise<IUser[]> {
        this.findAllCalls += 1;
        return super.findAll();
      }
    }

    const repository = new CountingRepository();
    const usecase = new CreateUserUseCase(repository);

    const user = await usecase.execute({
      id: "uid-novo",
      name: "Novo Usuário",
      email: "novo@example.com",
      accountsIds: [],
      categoriesIds: [],
    });

    expect(repository.findAllCalls).toBe(0);
    const saved = await repository.findById(user.id);
    expect(saved?.email).toBe("novo@example.com");
    expect(saved).not.toHaveProperty("password");
  });
});
