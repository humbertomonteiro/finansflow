export interface ICategory {
  id: string;
  name: string;
  description?: string;
  /** UID do dono. Ausente apenas em categorias padrão do sistema. */
  userId?: string;
  /** Categoria padrão do sistema (semeada fora do app, só leitura). */
  default?: boolean;
}
