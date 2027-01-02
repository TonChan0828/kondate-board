/** 1枚のカードだけを出す画面。たずねることや、案内が1つだけのときに使う。 */
export function Screen({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <p className="text-brand font-bold">献立ボード</p>
      <div className="mt-3 rounded-2xl bg-white p-5">
        <h1 className="text-xl leading-snug font-bold break-words">{title}</h1>
        {children}
      </div>
    </main>
  );
}
