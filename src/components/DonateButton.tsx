import { memo, useState, useEffect, useCallback, useRef } from 'react';
import { Zap, Copy, Check, ExternalLink, Loader2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useToast } from '@/hooks/useToast';
import { useIsMobile } from '@/hooks/useIsMobile';

const LIGHTNING_ADDRESS = 'odellxyz@lexe.app';
const BITCOIN_ONCHAIN_URL = 'https://pay.zaprite.com/pl_RYA8Fjr7xU';
const MONERO_ADDRESS = '88QY5YvXaBHHwLNdpHBZ8M5vuw9HcqHCKhGrzhwLYKDaKSyoZVMNVmcfytToVjYU8bDPyrFn8d529bE7wgTr4s2FRLdxq4R';
const CRYPTO_DONATION_URL = 'https://trocador.app/anonpay/?ticker_to=xmr&network_to=Mainnet&address=88QY5YvXaBHHwLNdpHBZ8M5vuw9HcqHCKhGrzhwLYKDaKSyoZVMNVmcfytToVjYU8bDPyrFn8d529bE7wgTr4s2FRLdxq4R&fiat_equiv=USD&name=Donate&description=Support+Wire&ticker_from=usdc&network_from=base&bgcolor=00000000';

function BitcoinIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      aria-hidden="true"
      className={className}
    >
      <circle cx="128" cy="128" r="128" fill="#F7931A" />
      <path
        fill="#FFFFFF"
        d="M180.5 111.7c2.4-16-9.8-24.6-26.5-30.3l5.4-21.7-13.2-3.3-5.3 21.1c-3.5-.9-7-1.7-10.6-2.5l5.3-21.3-13.2-3.3-5.4 21.7c-2.9-.7-5.7-1.3-8.4-2l0-.1-18.2-4.5-3.5 14.1s9.8 2.2 9.6 2.4c5.3 1.3 6.3 4.9 6.1 7.7l-6.1 24.6c.4.1.8.2 1.4.4l-1.4-.3-8.6 34.4c-.6 1.6-2.3 4-6 3.1.1.2-9.6-2.4-9.6-2.4l-6.6 15.1 17.2 4.3c3.2.8 6.3 1.6 9.4 2.4l-5.5 22 13.2 3.3 5.4-21.7c3.6 1 7.1 1.9 10.5 2.7l-5.4 21.6 13.2 3.3 5.5-21.9c22.5 4.3 39.4 2.5 46.5-17.8 5.7-16.4-.3-25.8-12.1-32 8.6-2 15.1-7.6 16.9-19.3zm-30.2 42.3c-4.1 16.4-31.7 7.5-40.6 5.3l7.2-29.1c9 2.2 37.7 6.7 33.4 23.8zm4.1-42.6c-3.7 14.9-26.7 7.3-34.1 5.5l6.6-26.4c7.4 1.9 31.4 5.3 27.5 20.9z"
      />
    </svg>
  );
}

function MoneroIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      aria-hidden="true"
      className={className}
      fill="currentColor"
    >
      <circle cx="128" cy="128" r="128" fill="#F2682A" />
      <path
        fill="#FFFFFF"
        d="M128 34c-52 0-94 42-94 94v44h40v-44c0-30 24-54 54-54s54 24 54 54v44h40v-44c0-52-42-94-94-94Z"
      />
      <path
        fill="#FFFFFF"
        d="M66 168h36v28H66zm88 0h36v28h-36z"
      />
    </svg>
  );
}
const PAYMENT_POLL_INTERVAL_MS = 3000;
const PAYMENT_POLL_MAX_DURATION_MS = 10 * 60 * 1000; // stop polling after 10 minutes

const presetAmounts = [2000, 4000, 21000, 42000, 100000];

interface LnurlPayEndpoint {
  callback: string;
  minSendable: number;
  maxSendable: number;
  commentAllowed?: number;
}

interface LightningInvoice {
  pr: string;
  verify?: string;
}

async function resolveLnurlEndpoint(): Promise<LnurlPayEndpoint> {
  const [name, domain] = LIGHTNING_ADDRESS.split('@');
  const url = `https://${domain}/.well-known/lnurlp/${name}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to resolve lightning address');
  return res.json();
}

async function fetchInvoice(amountSats: number, comment?: string): Promise<LightningInvoice> {
  const data = await resolveLnurlEndpoint();
  if (!data.callback) throw new Error('No callback URL found');

  const amountMsat = amountSats * 1000;
  if (data.minSendable && amountMsat < data.minSendable) {
    throw new Error(`Minimum amount is ${Math.ceil(data.minSendable / 1000)} sats`);
  }
  if (data.maxSendable && amountMsat > data.maxSendable) {
    throw new Error(`Maximum amount is ${Math.floor(data.maxSendable / 1000)} sats`);
  }

  const callbackUrl = new URL(data.callback);
  callbackUrl.searchParams.set('amount', amountMsat.toString());

  if (comment && comment.trim() && data.commentAllowed && data.commentAllowed > 0) {
    callbackUrl.searchParams.set('comment', comment.trim().slice(0, data.commentAllowed));
  }

  const invoiceRes = await fetch(callbackUrl.toString());
  if (!invoiceRes.ok) throw new Error('Failed to get invoice');
  const invoiceData = await invoiceRes.json();

  if (!invoiceData.pr) throw new Error('No invoice returned');
  return {
    pr: invoiceData.pr,
    verify: typeof invoiceData.verify === 'string' ? invoiceData.verify : undefined,
  };
}

export const DonateContent = memo(function DonateContent({
  onClose,
}: {
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [amount, setAmount] = useState<number | string>(21000);
  const [memo, setMemo] = useState('');
  const [invoice, setInvoice] = useState<string | null>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showMonero, setShowMonero] = useState(false);
  const [moneroQrCodeUrl, setMoneroQrCodeUrl] = useState('');
  const [moneroCopied, setMoneroCopied] = useState(false);
  const [donationCompleted, setDonationCompleted] = useState(false);
  const [paymentVerifyUrl, setPaymentVerifyUrl] = useState<string | null>(null);
  const [paymentDetected, setPaymentDetected] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollStartRef = useRef<number>(0);

  const handleGetInvoice = useCallback(async () => {
    const finalAmount = typeof amount === 'string' ? parseInt(amount, 10) : amount;
    if (!finalAmount || finalAmount <= 0) {
      toast({ title: 'Enter an amount', variant: 'destructive' });
      return;
    }

    setIsLoading(true);
    try {
      // Try WebLN first
      if (typeof window !== 'undefined' && window.webln) {
        try {
          const webln = window.webln;
          await webln.enable();
          const invoice = await fetchInvoice(finalAmount, memo);
          await webln.sendPayment(invoice.pr);
          toast({ title: 'Donation sent!', description: `You sent ${finalAmount} sats. Thank you!` });
          onClose();
          return;
        } catch {
          // WebLN failed or was rejected, fall through to QR
        }
      }
      const invoice = await fetchInvoice(finalAmount, memo);
      setInvoice(invoice.pr);
      setPaymentVerifyUrl(invoice.verify ?? null);
    } catch (err) {
      toast({ title: 'Error', description: (err as Error).message, variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [amount, memo, toast, onClose]);

  const handleCopy = async () => {
    if (!invoice) return;
    await navigator.clipboard.writeText(invoice);
    setCopied(true);
    toast({ title: 'Copied!', description: 'Invoice copied to clipboard' });
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePaid = async () => {
    if (!invoice) return;
    toast({ title: 'Thank you!', description: `Your support means everything.` });
    setDonationCompleted(true);
    setTimeout(() => window.location.reload(), 2000);
  };

  const handleMoneroDonate = () => {
    setShowMonero(true);
    setMoneroCopied(false);
  };

  const handleCopyMonero = async () => {
    await navigator.clipboard.writeText(MONERO_ADDRESS);
    setMoneroCopied(true);
    toast({ title: 'Copied!', description: 'Monero address copied to clipboard' });
    setTimeout(() => setMoneroCopied(false), 2000);
  };

  // Poll the provider's LNURL-verify endpoint for payment confirmation
  useEffect(() => {
    if (!invoice) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    pollStartRef.current = Date.now();

    const checkForPaymentConfirmation = async () => {
      // Stop polling after max duration
      if (Date.now() - pollStartRef.current > PAYMENT_POLL_MAX_DURATION_MS) {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        return;
      }

      if (!paymentVerifyUrl) return;

      try {
        const res = await fetch(paymentVerifyUrl, { cache: 'no-store' });
        if (res.ok) {
          const data: unknown = await res.json();
          const settled = Boolean(
            data &&
            typeof data === 'object' &&
            (
              (data as { settled?: boolean }).settled === true ||
              (data as { status?: string }).status === 'OK' &&
              Boolean((data as { preimage?: string }).preimage)
            ),
          );

          if (settled) {
            setPaymentDetected(true);
            if (pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          }
        }
      } catch {
        // Silently ignore provider polling errors
      }
    };

    // Initial check after a short delay
    const initialTimeout = setTimeout(checkForPaymentConfirmation, 2000);
    pollTimerRef.current = setInterval(checkForPaymentConfirmation, PAYMENT_POLL_INTERVAL_MS);

    return () => {
      clearTimeout(initialTimeout);
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [invoice, paymentVerifyUrl]);

  // Auto-confirm when payment confirmation is detected
  useEffect(() => {
    if (!paymentDetected || donationCompleted) return;

    const confirm = async () => {
      if (!invoice) return;
      toast({ title: 'Payment confirmed!', description: 'Payment confirmed. Thank you!' });
      setDonationCompleted(true);
      setTimeout(() => window.location.reload(), 2000);
    };

    void confirm();
  }, [paymentDetected, donationCompleted, invoice, toast]);

  // Generate QR code when invoice changes
  useEffect(() => {
    if (!invoice) {
      setQrCodeUrl('');
      return;
    }
    let cancelled = false;
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(invoice.toUpperCase(), {
      width: 400,
      margin: 2,
      color: { dark: '#000000', light: '#FFFFFF' },
    })).then((url) => {
      if (!cancelled) setQrCodeUrl(url);
    }).catch(() => {
      if (!cancelled) toast({ title: 'QR code unavailable', description: 'You can still copy the invoice or open it in your wallet.' });
    });
    return () => { cancelled = true; };
  }, [invoice, toast]);

  // Generate the Monero QR code when that donation view opens
  useEffect(() => {
    if (!showMonero) {
      setMoneroQrCodeUrl('');
      return;
    }
    let cancelled = false;
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(`monero:${MONERO_ADDRESS}`, {
      width: 400,
      margin: 2,
      color: { dark: '#000000', light: '#FFFFFF' },
    })).then((url) => {
      if (!cancelled) setMoneroQrCodeUrl(url);
    }).catch(() => {
      if (!cancelled) toast({ title: 'QR code unavailable', description: 'You can still copy the Monero address or open it in your wallet.' });
    });
    return () => { cancelled = true; };
  }, [showMonero, toast]);

  if (donationCompleted) {
    return (
      <div className="py-8 px-1 text-center space-y-3">
        <div className="text-4xl">🧡</div>
        <p className="text-sm text-muted-foreground">Thank you for supporting CITADEL WIRE!</p>
      </div>
    );
  }

  if (showMonero) {
    return (
      <div className="space-y-4 px-1">
        <div className="text-center">
          <span className="text-2xl font-bold">XMR</span>
          <span className="text-muted-foreground ml-1.5 text-sm">Monero</span>
        </div>

        <div className="flex justify-center">
          <div className="bg-white rounded-xl p-2.5 shadow-sm">
            {moneroQrCodeUrl ? (
              <img src={moneroQrCodeUrl} alt="Monero QR" className="w-52 h-52 sm:w-56 sm:h-56" />
            ) : (
              <div className="w-52 h-52 sm:w-56 sm:h-56 bg-muted animate-pulse rounded" />
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <Input
            value={MONERO_ADDRESS}
            readOnly
            className="font-mono text-[11px] flex-1 min-w-0"
            onClick={(e) => e.currentTarget.select()}
          />
          <Button variant="outline" size="icon" onClick={handleCopyMonero} className="shrink-0">
            {moneroCopied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>

        <Button
          variant="outline"
          className="w-full"
          onClick={() => window.open(`monero:${MONERO_ADDRESS}`, '_blank', 'noopener,noreferrer')}
        >
          <ExternalLink className="h-4 w-4 mr-2" />
          Open in Wallet
        </Button>

        <button
          onClick={() => setShowMonero(false)}
          className="text-xs text-muted-foreground/50 hover:text-muted-foreground w-full text-center transition-colors"
        >
          Back to Bitcoin donation
        </button>
      </div>
    );
  }

  if (invoice) {
    const displayAmount = typeof amount === 'string' ? parseInt(amount, 10) : amount;
    return (
      <div className="space-y-4 px-1">
        <div className="text-center">
          <span className="text-2xl font-bold">{displayAmount.toLocaleString()}</span>
          <span className="text-muted-foreground ml-1.5 text-sm">sats</span>
        </div>

        <div className="flex justify-center">
          <div className="bg-white rounded-xl p-2.5 shadow-sm">
            {qrCodeUrl ? (
              <img src={qrCodeUrl} alt="Lightning QR" className="w-52 h-52 sm:w-56 sm:h-56" />
            ) : (
              <div className="w-52 h-52 sm:w-56 sm:h-56 bg-muted animate-pulse rounded" />
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <Input
            value={invoice}
            readOnly
            className="font-mono text-[11px] flex-1 min-w-0"
            onClick={(e) => e.currentTarget.select()}
          />
          <Button variant="outline" size="icon" onClick={handleCopy} className="shrink-0">
            {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>

        <Button
          variant="outline"
          className="w-full"
          onClick={() => window.open(`lightning:${invoice}`, '_blank')}
        >
          <ExternalLink className="h-4 w-4 mr-2" />
          Open in Wallet
        </Button>

        <div className="flex items-center justify-center gap-2 py-1.5 text-xs text-muted-foreground/60">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>Waiting for payment confirmation...</span>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="w-full text-xs text-muted-foreground/60 hover:text-foreground"
          onClick={handlePaid}
        >
          Confirm manually
        </Button>

        <button
          onClick={() => { setInvoice(null); setPaymentVerifyUrl(null); setQrCodeUrl(''); setPaymentDetected(false); }}
          className="text-xs text-muted-foreground/50 hover:text-muted-foreground w-full text-center transition-colors"
        >
          Change amount
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 px-1">
      <ToggleGroup
        type="single"
        value={String(amount)}
        onValueChange={(v) => { if (v) setAmount(parseInt(v, 10)); }}
        className="grid grid-cols-5 gap-1.5"
      >
        {presetAmounts.map((a) => (
          <ToggleGroupItem key={a} value={String(a)} className="text-xs font-semibold tabular-nums py-2.5">
            {a >= 1000 ? `${a / 1000}k` : a}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="relative">
        <Input
          type="number"
          placeholder="Custom amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="pr-12"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground/50">sats</span>
      </div>

      <Input
        type="text"
        placeholder="add a message (optional)"
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
      />

      <Button onClick={handleGetInvoice} className="w-full" disabled={isLoading}>
        <Zap className="h-4 w-4 mr-2" />
        {isLoading ? 'Getting invoice...' : 'Donate Bitcoin (Lightning)'}
      </Button>

      <div className="relative flex items-center py-0.5">
        <div className="flex-grow border-t border-border/50" />
        <span className="mx-3 shrink-0 text-[11px] uppercase tracking-wider text-muted-foreground/50">
          or donate with
        </span>
        <div className="flex-grow border-t border-border/50" />
      </div>

      <div className="space-y-2.5">
        <Button
          variant="outline"
          className="w-full"
          asChild
        >
          <a
            href={BITCOIN_ONCHAIN_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <BitcoinIcon className="h-4 w-4 mr-2 shrink-0" />
            Donate Bitcoin (On-Chain)
            <ExternalLink className="h-3.5 w-3.5 ml-1.5 opacity-50 shrink-0" />
          </a>
        </Button>

        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={handleMoneroDonate}
        >
          <MoneroIcon className="h-4 w-4 mr-2 shrink-0" />
          Donate Monero
        </Button>

        <Button
          type="button"
          variant="outline"
          className="w-full"
          asChild
        >
          <a
            href={CRYPTO_DONATION_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ArrowRight className="h-4 w-4 mr-2 shrink-0" />
            Donate Crypto
          </a>
        </Button>
      </div>
    </div>
  );
});

export function DonateButton() {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <>
        <button
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 transition-colors text-xs font-semibold"
        >
          <Zap className="h-3.5 w-3.5" />
          Donate
        </button>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            className="rounded-t-2xl max-h-[90dvh] overflow-y-auto will-change-transform"
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <SheetHeader className="text-center pb-2">
              <SheetTitle>Support CITADEL WIRE</SheetTitle>
            </SheetHeader>
            <div className="px-2 pb-6">
              <DonateContent onClose={() => setOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 transition-colors text-xs font-semibold"
      >
        <Zap className="h-3.5 w-3.5" />
        Donate
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="sm:max-w-[400px] will-change-transform"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>Support CITADEL WIRE</DialogTitle>
          </DialogHeader>
          <DonateContent onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
