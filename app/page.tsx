import { redirect } from "next/navigation";

/** 献立の画面ができるまでは、レシピを最初の画面にする。 */
export default function HomePage() {
  redirect("/recipes");
}
