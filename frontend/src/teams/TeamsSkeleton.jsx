import "./TeamsPage.css";

// The route and the list request use the same card geometry as the loaded directory.
export function TeamListSkeleton() {
  return (
    <ul aria-hidden="true" className="club-grid">
      {Array.from({ length: 20 }, (_, index) => (
        <li key={index} className="club-card">
          <div className="club-banner">
            <div className="skeleton size-20 rounded-full" />
          </div>
          <div className="club-caption">
            <div className="w-3/4 space-y-2">
              <div className="skeleton h-5 w-full" />
              <div className="skeleton h-3 w-2/3" />
            </div>
          </div>
          <div className="club-results">
            <div className="skeleton h-6 w-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function TeamsSkeleton() {
  return (
    <div aria-hidden="true" className="teams-directory">
      <div className="skeleton mb-5 h-10 w-64 max-w-full sm:h-12" />
      <TeamListSkeleton />
    </div>
  );
}
