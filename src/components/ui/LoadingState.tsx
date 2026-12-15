export function LoadingState() {
  return <div className="page-content loading-state" role="status" aria-label="Loading workspace"><span className="sr-only">Loading workspace</span><div className="skeleton skeleton-title" /><div className="skeleton skeleton-toolbar" />{[1, 2, 3, 4].map(i => <div className="skeleton skeleton-row" key={i} />)}</div>;
}
