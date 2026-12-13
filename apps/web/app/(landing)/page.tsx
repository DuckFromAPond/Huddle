import { redirect } from "next/navigation";

/** "/" goes straight to the app  */
export default function Home() {
  redirect("/projects");
}
