import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { MessageSquare } from 'lucide-react';
import { toast } from 'sonner';

export function BetaFeedback() {
  const { user } = useAuth();
  const [category, setCategory] = useState<'bug' | 'suggestion' | 'account'>('bug');
  const [body, setBody] = useState('');
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user || pending || body.trim().length < 10) return;
    setPending(true);
    try {
      const { error } = await supabase.from('beta_feedback' as never).insert({
        user_id: user.id, category, body: body.trim(),
      } as never);
      if (error) throw error;
      setBody('');
      setOpen(false);
      toast.success('Feedback received. Thank you for testing Zrizin!');
    } catch {
      toast.error('Could not send feedback. Your message is still here; try again.');
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="card-elevated rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-3">
        <MessageSquare className="w-5 h-5 text-primary" />
        <div className="flex-1">
          <p className="font-semibold text-sm">Help improve Zrizin</p>
          <p className="text-xs text-muted-foreground">Report an issue or suggest an improvement.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setOpen(v => !v)} aria-expanded={open}>{open ? 'Close' : 'Feedback'}</Button>
      </div>
      {open && (
        <form onSubmit={submit} className="space-y-3">
          <Label htmlFor="feedback-category">Type</Label>
          <select id="feedback-category" className="w-full rounded-md border bg-card p-2 text-sm" value={category} onChange={e => setCategory(e.target.value as typeof category)}>
            <option value="bug">Something is broken</option>
            <option value="suggestion">Suggestion</option>
            <option value="account">Account or deletion request</option>
          </select>
          <Label htmlFor="feedback-body">What happened?</Label>
          <Textarea id="feedback-body" value={body} onChange={e => setBody(e.target.value)} minLength={10} maxLength={2000} required placeholder="What did you expect? What happened instead?" rows={4} />
          <p className="text-xs text-muted-foreground">Only the Zrizin team can read this. Do not include passwords, verification links or sensitive personal details. Account requests are reviewed manually.</p>
          <Button type="submit" className="w-full" disabled={pending || body.trim().length < 10}>{pending ? 'Sending…' : 'Send feedback'}</Button>
        </form>
      )}
    </section>
  );
}
