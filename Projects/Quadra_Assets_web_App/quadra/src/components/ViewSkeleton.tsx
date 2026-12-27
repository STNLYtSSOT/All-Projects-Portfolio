/** Placeholder with the shape of a page, shown while its figures load. */
export default function ViewSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-6 animate-pulse">
      <div className="h-8 w-48 rounded-xl bg-raised" />
      <div className="grid md:grid-cols-3 gap-5">
        {[0, 1, 2].map(i => <div key={i} className="h-28 rounded-2xl bg-raised" />)}
      </div>
      <div className="h-72 rounded-2xl bg-raised" />
    </div>
  );
}
