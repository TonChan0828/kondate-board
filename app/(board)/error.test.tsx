import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import ErrorPage from "./error";

type Props = { children?: ReactNode; type?: string; onClick?: () => void };

function buttonsIn(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(buttonsIn);
  if (!isValidElement<Props>(node)) return [];
  return node.type === "button" ? [node] : buttonsIn(node.props.children);
}

describe("表示できなかったときの「もう一度表示する」", () => {
  it("サーバーから読み直す", () => {
    const actions = { retry: vi.fn(), reset: vi.fn() };
    const [button] = buttonsIn(ErrorPage(actions));
    button?.props.onClick?.();
    // reset は画面側の状態を戻すだけで、失敗した結果がまた出る
    expect(actions.retry).toHaveBeenCalledOnce();
  });
});
