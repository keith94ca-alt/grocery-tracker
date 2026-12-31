import { TripCard } from "@/components/TripCards";
import { Empty, PageHeader } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { getTrips } from "@/server/trips";

export default async function TripsPage() {
  const trips = await getTrips();
  return (
    <>
      <PageHeader back="/reports" eyebrow="Paid vs the cheapest" title="Trips" />
      {trips.length === 0 ? (
        <Empty>No trips yet. Tick things off the list, then log what you paid: this shows how it compares with buying everything where it was cheapest.</Empty>
      ) : (
        trips.map((t) => <TripCard key={t.date} trip={t} title={formatDate(t.date)} />)
      )}
    </>
  );
}
