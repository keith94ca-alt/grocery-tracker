import Link from "next/link";
import { BTN, Empty, PageHeader } from "@/components/ui";

export default function NotFound() {
  return (
    <>
      <PageHeader eyebrow="Not found" title="That isn't here any more" />
      <Empty>It may have been deleted or merged into another item, maybe on the other phone.</Empty>
      <Link href="/items" className={`${BTN} mt-4 w-full`}>
        Go to items
      </Link>
    </>
  );
}
