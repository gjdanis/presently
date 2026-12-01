// Leaves room at the bottom on phones for the tab bar that DashboardNav renders.
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <div className="pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">{children}</div>
}
