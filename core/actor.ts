/** 画面を操作している本人。献立を登録できるのはこの相手だけ。 */
export type HumanActor = { kind: "human"; userId: string; householdId: string };

/** 利用者の代わりに動く AI や API キー。献立は読むことと提案することだけができる。 */
export type ExternalActor = {
  kind: "external";
  source: "api" | "mcp";
  userId: string;
  clientId: string;
  householdId: string;
  access: "read" | "propose";
};

export type Actor = HumanActor | ExternalActor;
