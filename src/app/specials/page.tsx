import { PageHeader } from "@/components/ui";

export default function SpecialsPage() {
  return (
    <>
      <PageHeader eyebrow="This week" title="Specials" />
      <p className="rounded-2xl bg-chip px-4 py-3 text-[13px] leading-snug text-muted">
        Coming in phase 3: this week&apos;s Flipp specials for the Burlington area, matched to the things you buy and
        judged against what you paid.
      </p>
    </>
  );
}
