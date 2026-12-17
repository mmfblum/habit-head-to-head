import { Button } from '@/components/ui/button';

export function LoadError({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <div className="mx-auto max-w-sm rounded-xl border border-border bg-card p-6 text-center" role="alert">
      <h2 className="font-display text-lg font-semibold">Couldn't load {label}</h2>
      <p className="mt-2 text-sm text-muted-foreground">Check your connection and try again. Your saved data has not been changed.</p>
      <Button className="mt-4" onClick={onRetry}>Try again</Button>
    </div>
  );
}
