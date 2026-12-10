import { getListView } from "@/server/list";
import ListClient from "./ListClient";

export default async function ListPage() {
  return <ListClient initial={await getListView()} />;
}
