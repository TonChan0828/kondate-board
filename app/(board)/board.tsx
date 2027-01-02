import Link from "next/link";
import { Icon } from "./icons";

const ITEMS = [
  { key: "recipes", href: "/recipes", label: "レシピ", icon: "book" },
  { key: "add", href: "/add?tab=recipe", label: "登録", icon: "plus" },
] as const;

type Props = {
  current: (typeof ITEMS)[number]["key"];
  canEdit: boolean;
  children: React.ReactNode;
};

/** メニューの付いた画面の枠。メニューには、使える画面だけを出す。 */
export function Board({ current, canEdit, children }: Props) {
  return (
    <div className="min-h-dvh md:flex">
      <nav
        aria-label="メニュー"
        className="border-brand fixed inset-x-0 bottom-0 z-10 flex border-t-2 bg-white p-1.5 md:sticky md:top-0 md:h-dvh md:w-40 md:shrink-0 md:flex-col md:gap-1 md:border-t-0 md:border-r-2 md:p-3"
      >
        <p className="text-brand hidden px-2 py-3 font-bold md:block">献立ボード</p>
        {ITEMS.filter(({ key }) => canEdit || key !== "add").map(({ key, href, label, icon }) => (
          <Link
            key={key}
            href={href}
            aria-current={key === current ? "page" : undefined}
            className="aria-[current=page]:bg-accent/70 flex min-h-12 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs font-bold md:min-h-10 md:flex-none md:flex-row md:justify-start md:gap-3 md:px-3 md:text-sm"
          >
            <Icon name={icon} />
            {label}
          </Link>
        ))}
      </nav>
      <main className="min-w-0 flex-1 px-5 pt-6 pb-28 md:px-7 md:pb-10">{children}</main>
    </div>
  );
}
