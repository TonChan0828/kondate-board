import { unstable_rethrow } from "next/navigation";
import { logFailure } from "@/lib/log";

/** 画面に出すものを読む。失敗したら記録を残し、error.tsx に任せる。 */
export async function read<Found>(where: string, run: () => Promise<Found>): Promise<Found> {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    logFailure(where, error);
    // そのまま投げると、接続先などの入った文言を Next.js がログに残す
    throw new Error(`failed: ${where}`);
  }
}
