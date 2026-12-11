import { Brand } from "@/components/brand"

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-muted/40 p-4">
      <Brand className="text-lg" />
      <div className="w-full max-w-sm">{children}</div>
    </main>
  )
}
