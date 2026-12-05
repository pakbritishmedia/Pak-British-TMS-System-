/** Re-mounts on every page change, giving each new page a short fade-in. */
export default function PortalTemplate({ children }: { children: React.ReactNode }) {
  return <div className="app-enter">{children}</div>;
}
