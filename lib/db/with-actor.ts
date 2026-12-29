import type { TransactionSql } from "postgres";
import type { Actor } from "@/core/actor";
import { claimsOf } from "./claims";
import { connection } from "./client";

export type Tx = TransactionSql;

/** 相手の権限に切り替えたトランザクションの中で、読み書きする。 */
export async function withActor<T>(actor: Actor, run: (tx: Tx) => Promise<T>): Promise<T> {
  const claims = JSON.stringify(claimsOf(actor));
  const result = await connection().begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`set local role kondate_user`;
    return run(tx);
  });
  return result as T;
}
