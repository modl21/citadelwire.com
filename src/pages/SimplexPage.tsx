import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSeoMeta } from '@unhead/react';
import { ArrowLeft, Check, Copy, ExternalLink, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export const SIMPLEX_CHANNEL_URL =
  'https://smp4.simplex.im/c#pnthhrx5BfdJEdTJ6QOEhEJ6g-hdwuOiMEFu6dpj3cQ';

export default function SimplexPage() {
  const [copied, setCopied] = useState(false);

  const title = 'Join CITADEL WIRE on SimpleX';
  const description =
    'Follow CITADEL WIRE live on SimpleX Chat — independent global news, markets, and tech delivered privately with zero accounts.';

  useSeoMeta({
    title,
    description,
    ogSiteName: 'CITADEL WIRE',
    ogTitle: title,
    ogDescription: description,
    ogUrl: 'https://citadelwire.com/simplex',
    ogImage: 'https://citadelwire.com/og-simplex.png',
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: title,
    twitterDescription: description,
    twitterImage: 'https://citadelwire.com/og-simplex.png',
  });

  useEffect(() => {
    window.location.replace(SIMPLEX_CHANNEL_URL);
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SIMPLEX_CHANNEL_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted webviews
    }
  };

  return (
    <div className="min-h-screen bg-background safe-x flex items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md border-border/60 bg-card/80 shadow-xl">
        <CardContent className="p-6 text-center space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 ring-1 ring-sky-400/35">
            <MessageSquare className="h-7 w-7 text-sky-400" />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-black tracking-tight text-foreground">
              Opening CITADEL WIRE on SimpleX…
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Independent global news, markets, and tech delivered live inside SimpleX Chat — no accounts, no tracking.
            </p>
          </div>

          <div className="space-y-2.5 pt-1">
            <Button asChild className="w-full">
              <a href={SIMPLEX_CHANNEL_URL} rel="noopener noreferrer">
                <span>Open SimpleX Channel</span>
                <ExternalLink className="h-4 w-4 ml-2" />
              </a>
            </Button>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => void handleCopy()}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 mr-2 text-emerald-400" />
                  <span>Invite Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 mr-2" />
                  <span>Copy SimpleX Invite Link</span>
                </>
              )}
            </Button>
          </div>

          <div className="pt-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to CITADEL WIRE</span>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
