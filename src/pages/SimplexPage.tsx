import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSeoMeta } from '@unhead/react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  MessageSquare,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { TickerBar } from '@/components/TickerBar';
import { useAuthor } from '@/hooks/useAuthor';
import { CITADEL_PUBKEY } from '@/hooks/useCitadelFeed';

export const SIMPLEX_CHANNEL_URL =
  'https://smp4.simplex.im/c#pnthhrx5BfdJEdTJ6QOEhEJ6g-hdwuOiMEFu6dpj3cQ';

const SIMPLEX_DOWNLOAD_URL = 'https://simplex.chat/downloads/';

const VALUE_POINTS = [
  { icon: ShieldCheck, label: 'No user IDs' },
  { icon: Lock, label: 'End-to-end encrypted' },
  { icon: Radio, label: 'Live 24/7' },
] as const;

function SimplexHeader() {
  const author = useAuthor(CITADEL_PUBKEY);
  const metadata = author.data?.metadata;

  return (
    <header className="sticky top-0 z-50 safe-top border-b border-border/40 bg-background/95 md:bg-background/85 md:backdrop-blur-md">
      <div className="mx-auto flex max-w-3xl flex-col gap-2 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <Link
            to="/"
            className="flex min-w-0 shrink-0 items-center gap-2 text-sm font-black tracking-[-0.02em] hover:opacity-80"
          >
            <Avatar className="h-8 w-8 shrink-0 ring-2 ring-border/40">
              {metadata?.picture ? (
                <AvatarImage
                  src={metadata.picture}
                  alt={metadata.display_name ?? metadata.name ?? 'CITADEL WIRE'}
                />
              ) : null}
              <AvatarFallback className="text-[10px] font-bold bg-primary text-primary-foreground">
                CW
              </AvatarFallback>
            </Avatar>
            <span className="hidden xs:inline sm:inline">CITADEL WIRE</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-3.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Wire
          </Link>
        </div>
        <div data-nosnippet="" className="min-w-0 overflow-x-auto pb-0.5 scrollbar-none">
          <TickerBar live={false} />
        </div>
      </div>
    </header>
  );
}

export default function SimplexPage() {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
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
    let cancelled = false;
    QRCode.toDataURL(SIMPLEX_CHANNEL_URL, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#090c12', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrCodeUrl(url);
      })
      .catch(() => {
        // Leave QR fallback blank if canvas encoding fails
      });
    return () => {
      cancelled = true;
    };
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
    <div className="min-h-screen bg-background safe-x">
      <SimplexHeader />

      <main className="mx-auto w-full max-w-md px-4 pt-7 pb-8 sm:px-6 sm:pt-9">
        {/* Hero */}
        <div className="text-center mb-5">
          <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 ring-1 ring-sky-400/35 shadow-[0_0_40px_rgba(56,189,248,0.2)]">
            <MessageSquare className="h-6 w-6 text-sky-400" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
            CITADEL WIRE on SimpleX
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-sm mx-auto">
            Independent global news, markets, and tech — delivered live with private, zero-account messaging.
          </p>
        </div>

        {/* Invite Card with QR + Actions */}
        <Card className="border-border/60 bg-card/75 shadow-xl shadow-sky-500/5">
          <CardContent className="p-4 sm:p-5 space-y-4">
            {/* Scannable QR Code (ideal for desktop readers joining on mobile) */}
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label="Copy SimpleX channel invite link"
                className="group relative block rounded-2xl bg-white p-2.5 shadow-sm ring-1 ring-border/40 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                {qrCodeUrl ? (
                  <img
                    src={qrCodeUrl}
                    alt="QR code to join CITADEL WIRE on SimpleX"
                    className="h-44 w-44 sm:h-48 sm:w-48 transition-opacity group-hover:opacity-95"
                  />
                ) : (
                  <div className="h-44 w-44 sm:h-48 sm:w-48 animate-pulse rounded-lg bg-muted" />
                )}
                {copied && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl bg-zinc-950/85 text-white backdrop-blur-[2px]">
                    <div className="mb-1.5 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20 ring-1 ring-emerald-400/50">
                      <Check className="h-6 w-6 text-emerald-400" />
                    </div>
                    <span className="text-xs font-semibold tracking-wide">Invite Link Copied</span>
                  </div>
                )}
              </button>
              <span className="text-[11px] text-muted-foreground/65">
                Scan with your phone or tap QR to copy link
              </span>
            </div>

            {/* Primary & Secondary Actions */}
            <div className="space-y-2.5">
              <Button
                asChild
                className="w-full bg-sky-500 text-zinc-950 font-bold hover:bg-sky-400"
              >
                <a href={SIMPLEX_CHANNEL_URL} target="_blank" rel="noopener noreferrer">
                  <span>Open in SimpleX</span>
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
                    <span>Copy Invite Link</span>
                  </>
                )}
              </Button>
            </div>

            {/* Newcomer Download Link */}
            <div className="pt-2 border-t border-border/40 text-center">
              <a
                href={SIMPLEX_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-sky-400 transition-colors"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>New to SimpleX? Download SimpleX Chat (iOS · Android · Desktop)</span>
              </a>
            </div>
          </CardContent>
        </Card>

        {/* Value points */}
        <div className="mt-7 flex items-center justify-center gap-4 sm:gap-6">
          {VALUE_POINTS.map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium text-muted-foreground/65"
            >
              <Icon className="h-3.5 w-3.5 text-sky-400/80 shrink-0" />
              <span className="whitespace-nowrap">{label}</span>
            </div>
          ))}
        </div>
      </main>

      {/* Footer */}
      <footer className="px-4 sm:px-6 py-8 border-t border-border/20">
        <div className="mx-auto max-w-md flex items-center justify-center gap-4 text-[11px] text-muted-foreground/50">
          <Link to="/" className="hover:text-foreground transition-colors">
            Live Wire
          </Link>
          <Link to="/briefings" className="hover:text-foreground transition-colors">
            Briefings
          </Link>
          <Link to="/about" className="hover:text-foreground transition-colors">
            About
          </Link>
          <Link to="/donate" className="hover:text-foreground transition-colors">
            Donate
          </Link>
        </div>
      </footer>
    </div>
  );
}
