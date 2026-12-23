export default function NotFound() {
  return (
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-bg px-5 text-text">
      <main className="w-full max-w-md border border-border bg-surface p-8">
        <p className="font-hud text-sm font-semibold uppercase tracking-widest text-ion">Zhadina Budget</p>
        <h1 className="mt-4 text-3xl font-semibold">404 Page Not Found</h1>
        <p className="mt-3 text-muted">Did you forget to add the page to the router?</p>
      </main>
    </div>
  );
}
