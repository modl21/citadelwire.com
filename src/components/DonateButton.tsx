import { memo, useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Zap,
  Copy,
  Check,
  ExternalLink,
  Loader2,
  ArrowRight,
  RefreshCw,
  Clock,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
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
import { useMarketData } from '@/hooks/useMarketData';

const LIGHTNING_ADDRESS = 'odellxyz@lexe.app';
const BITCOIN_ONCHAIN_URL = 'https://pay.zaprite.com/pl_nrklzif3Yc';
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
const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const DEFAULT_BOLT11_EXPIRY_SECONDS = 3600;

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

function formatUsdFromSats(sats: number, btcPrice: number | null | undefined, compact = false): string | null {
  if (!btcPrice || !Number.isFinite(sats) || sats <= 0) return null;
  const usd = (sats / 100_000_000) * btcPrice;
  if (!Number.isFinite(usd) || usd <= 0) return null;

  if (compact) {
    if (usd < 0.01) return '<$0.01';
    if (usd < 1) return `~$${usd.toFixed(2)}`;
    return `~$${Math.round(usd).toLocaleString('en-US')}`;
  }

  if (usd < 0.01) return '<$0.01';
  if (usd < 1000) {
    return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `$${usd.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

function parseBolt11ExpiryMs(paymentRequest: string): number | null {
  try {
    const pr = paymentRequest.trim().toLowerCase().replace(/^lightning:/, '');
    const sepIndex = pr.lastIndexOf('1');
    if (sepIndex <= 0) return null;

    // Exclude 104-char signature + 6-char Bech32 checksum from the data part
    const dataPart = pr.slice(sepIndex + 1, pr.length - 110);
    if (dataPart.length < 7) return null;

    const words: number[] = [];
    for (let i = 0; i < dataPart.length; i++) {
      const value = BECH32_CHARSET.indexOf(dataPart[i]);
      if (value === -1) return null;
      words.push(value);
    }

    // First 7 5-bit words encode the 35-bit Unix timestamp (seconds)
    let timestamp = 0;
    for (let i = 0; i < 7; i++) {
      timestamp = timestamp * 32 + words[i];
    }
    if (timestamp <= 0) return null;

    let expirySeconds = DEFAULT_BOLT11_EXPIRY_SECONDS;
    let cursor = 7;
    while (cursor + 3 <= words.length) {
      const tagType = words[cursor];
      const dataLength = words[cursor + 1] * 32 + words[cursor + 2];
      cursor += 3;
      if (cursor + dataLength > words.length) break;

      // Tag 6 ('x') is expiry duration in seconds
      if (tagType === 6) {
        let parsedExpiry = 0;
        for (let i = 0; i < dataLength; i++) {
          parsedExpiry = parsedExpiry * 32 + words[cursor + i];
        }
        if (parsedExpiry > 0) {
          expirySeconds = parsedExpiry;
        }
        break;
      }

      cursor += dataLength;
    }

    return (timestamp + expirySeconds) * 1000;
  } catch {
    return null;
  }
}

function formatCountdown(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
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
  isPage = false,
}: {
  onClose?: () => void;
  isPage?: boolean;
}) {
  const { toast } = useToast();
  const { data: marketData } = useMarketData(false);
  const btcPrice = marketData?.btcPrice ?? null;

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
  const [completedAmount, setCompletedAmount] = useState<number | null>(null);
  const [paymentVerifyUrl, setPaymentVerifyUrl] = useState<string | null>(null);
  const [paymentDetected, setPaymentDetected] = useState(false);
  const [invoiceExpiresAt, setInvoiceExpiresAt] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moneroCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const parsedAmount = typeof amount === 'string' ? parseInt(amount, 10) : amount;
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const isInvoiceExpired = Boolean(invoice && invoiceExpiresAt !== null && remainingSeconds <= 0);

  const resetInvoiceState = useCallback(() => {
    setInvoice(null);
    setPaymentVerifyUrl(null);
    setQrCodeUrl('');
    setPaymentDetected(false);
    setInvoiceExpiresAt(null);
    setRemainingSeconds(0);
    setCopied(false);
  }, []);

  const resetAll = useCallback(() => {
    resetInvoiceState();
    setShowMonero(false);
    setMoneroCopied(false);
    setDonationCompleted(false);
    setCompletedAmount(null);
  }, [resetInvoiceState]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (moneroCopyTimerRef.current) clearTimeout(moneroCopyTimerRef.current);
    };
  }, []);

  const handleGetInvoice = useCallback(async () => {
    const finalAmount = typeof amount === 'string' ? parseInt(amount, 10) : amount;
    if (!finalAmount || finalAmount <= 0) {
      toast({ title: 'Enter an amount', variant: 'destructive' });
      return;
    }

    setIsLoading(true);
    setPaymentDetected(false);
    setCopied(false);
    try {
      // Fetch invoice once and reuse it if WebLN fails or is rejected
      const fetchedInvoice = await fetchInvoice(finalAmount, memo);

      if (typeof window !== 'undefined' && window.webln) {
        try {
          const webln = window.webln;
          await webln.enable();
          await webln.sendPayment(fetchedInvoice.pr);
          setCompletedAmount(finalAmount);
          setDonationCompleted(true);
          toast({
            title: 'Donation sent!',
            description: `You sent ${finalAmount.toLocaleString()} sats. Thank you!`,
          });
          return;
        } catch {
          // WebLN failed or was rejected, fall through to QR using the fetched invoice
        }
      }

      const now = Date.now();
      const parsedExpiryMs = parseBolt11ExpiryMs(fetchedInvoice.pr);
      const effectiveExpiryMs =
        parsedExpiryMs && parsedExpiryMs > now
          ? Math.min(parsedExpiryMs, now + PAYMENT_POLL_MAX_DURATION_MS)
          : now + PAYMENT_POLL_MAX_DURATION_MS;

      setInvoice(fetchedInvoice.pr);
      setPaymentVerifyUrl(fetchedInvoice.verify ?? null);
      setInvoiceExpiresAt(effectiveExpiryMs);
      setRemainingSeconds(Math.max(1, Math.ceil((effectiveExpiryMs - now) / 1000)));
    } catch (err) {
      toast({ title: 'Error', description: (err as Error).message, variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [amount, memo, toast]);

  const handleCopy = useCallback(async () => {
    if (!invoice || isInvoiceExpired) return;
    try {
      await navigator.clipboard.writeText(invoice);
      setCopied(true);
      toast({ title: 'Copied!', description: 'Invoice copied to clipboard' });
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ title: 'Could not copy', description: 'Select the invoice field to copy manually.', variant: 'destructive' });
    }
  }, [invoice, isInvoiceExpired, toast]);

  const handlePaid = useCallback(() => {
    if (!invoice) return;
    setCompletedAmount(validAmount || null);
    setDonationCompleted(true);
    toast({ title: 'Thank you!', description: 'Your support means everything.' });
  }, [invoice, validAmount, toast]);

  const handleMoneroDonate = () => {
    setShowMonero(true);
    setMoneroCopied(false);
  };

  const handleCopyMonero = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(MONERO_ADDRESS);
      setMoneroCopied(true);
      toast({ title: 'Copied!', description: 'Monero address copied to clipboard' });
      if (moneroCopyTimerRef.current) clearTimeout(moneroCopyTimerRef.current);
      moneroCopyTimerRef.current = setTimeout(() => setMoneroCopied(false), 1800);
    } catch {
      toast({ title: 'Could not copy', description: 'Select the address field to copy manually.', variant: 'destructive' });
    }
  }, [toast]);

  // Live 1-second invoice expiry countdown
  useEffect(() => {
    if (!invoice || !invoiceExpiresAt || donationCompleted) {
      return;
    }

    const updateRemaining = () => {
      const secs = Math.max(0, Math.ceil((invoiceExpiresAt - Date.now()) / 1000));
      setRemainingSeconds(secs);
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [invoice, invoiceExpiresAt, donationCompleted]);

  // Poll the provider's LNURL-verify endpoint until confirmed or expired
  useEffect(() => {
    if (!invoice || !paymentVerifyUrl || donationCompleted || isInvoiceExpired) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    const checkForPaymentConfirmation = async () => {
      if (invoiceExpiresAt && Date.now() >= invoiceExpiresAt) {
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        return;
      }

      try {
        const res = await fetch(paymentVerifyUrl, { cache: 'no-store' });
        if (res.ok) {
          const data: unknown = await res.json();
          const settled = Boolean(
            data &&
            typeof data === 'object' &&
            (
              (data as { settled?: boolean }).settled === true ||
              ((data as { status?: string }).status === 'OK' &&
                Boolean((data as { preimage?: string }).preimage))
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

    const initialTimeout = setTimeout(checkForPaymentConfirmation, 2000);
    pollTimerRef.current = setInterval(checkForPaymentConfirmation, PAYMENT_POLL_INTERVAL_MS);

    return () => {
      clearTimeout(initialTimeout);
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [invoice, paymentVerifyUrl, invoiceExpiresAt, donationCompleted, isInvoiceExpired]);

  // Auto-confirm when payment confirmation is detected (no page reload!)
  useEffect(() => {
    if (!paymentDetected || donationCompleted) return;
    if (!invoice) return;

    setCompletedAmount(validAmount || null);
    setDonationCompleted(true);
    toast({ title: 'Payment confirmed!', description: 'Thank you for supporting CITADEL WIRE!' });
  }, [paymentDetected, donationCompleted, invoice, validAmount, toast]);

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
    const completedUsd = completedAmount ? formatUsdFromSats(completedAmount, btcPrice) : null;
    return (
      <div className="py-6 px-1 text-center space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-500/35">
          <CheckCircle2 className="h-7 w-7 text-emerald-400" />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-bold tracking-tight">Thank you for your support!</h3>
          {completedAmount ? (
            <p className="text-sm font-semibold text-amber-400 tabular-nums">
              {completedAmount.toLocaleString()} sats
              {completedUsd && (
                <span className="text-muted-foreground font-normal ml-1.5">
                  (≈ {completedUsd})
                </span>
              )}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
            Readers like you keep CITADEL WIRE independent, ad-free, and running 24/7.
          </p>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          {isPage ? (
            <Button className="w-full" asChild>
              <Link to="/">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to CITADEL WIRE
              </Link>
            </Button>
          ) : (
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                resetAll();
                onClose?.();
              }}
            >
              Done
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full text-xs text-muted-foreground hover:text-foreground"
            onClick={resetAll}
          >
            Donate again
          </Button>
        </div>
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

        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyMonero}
            aria-label="Copy Monero address"
            className="group relative block bg-white rounded-xl p-2.5 shadow-sm transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            {moneroQrCodeUrl ? (
              <img
                src={moneroQrCodeUrl}
                alt="Monero QR"
                className="w-52 h-52 sm:w-56 sm:h-56 transition-opacity group-hover:opacity-95"
              />
            ) : (
              <div className="w-52 h-52 sm:w-56 sm:h-56 bg-muted animate-pulse rounded" />
            )}
            {moneroCopied && (
              <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-zinc-950/80 text-white backdrop-blur-[2px]">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20 ring-1 ring-emerald-400/50 mb-1.5">
                  <Check className="h-6 w-6 text-emerald-400" />
                </div>
                <span className="text-xs font-semibold tracking-wide">Copied!</span>
              </div>
            )}
          </button>
          <span className="text-[11px] text-muted-foreground/55">
            Tap QR code to copy
          </span>
        </div>

        <div className="flex gap-2">
          <Input
            value={MONERO_ADDRESS}
            readOnly
            className="font-mono text-[11px] flex-1 min-w-0"
            onClick={(e) => e.currentTarget.select()}
          />
          <Button variant="outline" size="icon" onClick={handleCopyMonero} className="shrink-0" aria-label="Copy Monero address">
            {moneroCopied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>

        <Button variant="outline" className="w-full" asChild>
          <a href={`monero:${MONERO_ADDRESS}`}>
            <ExternalLink className="h-4 w-4 mr-2" />
            Open in Wallet
          </a>
        </Button>

        <button
          type="button"
          onClick={() => setShowMonero(false)}
          className="text-xs text-muted-foreground/50 hover:text-muted-foreground w-full text-center transition-colors"
        >
          Back to Bitcoin donation
        </button>
      </div>
    );
  }

  if (invoice) {
    const invoiceUsd = formatUsdFromSats(validAmount, btcPrice);
    const isExpiringSoon = !isInvoiceExpired && remainingSeconds > 0 && remainingSeconds <= 60;

    return (
      <div className="space-y-4 px-1">
        <div className="text-center">
          <div className="flex items-baseline justify-center gap-1.5">
            <span className="text-2xl font-bold tabular-nums">{validAmount.toLocaleString()}</span>
            <span className="text-muted-foreground text-sm">sats</span>
          </div>
          {invoiceUsd && (
            <p className="text-xs text-amber-400/90 font-medium tabular-nums mt-0.5">
              ≈ {invoiceUsd} USD
            </p>
          )}
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="relative">
            <button
              type="button"
              onClick={handleCopy}
              disabled={isInvoiceExpired}
              aria-label="Copy Lightning invoice"
              className="group relative block bg-white rounded-xl p-2.5 shadow-sm transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:cursor-default disabled:active:scale-100"
            >
              {qrCodeUrl ? (
                <img
                  src={qrCodeUrl}
                  alt="Lightning QR"
                  className={`w-52 h-52 sm:w-56 sm:h-56 transition-opacity ${isInvoiceExpired ? 'opacity-15 blur-[2px]' : 'group-hover:opacity-95'}`}
                />
              ) : (
                <div className="w-52 h-52 sm:w-56 sm:h-56 bg-muted animate-pulse rounded" />
              )}

              {copied && !isInvoiceExpired && (
                <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-zinc-950/80 text-white backdrop-blur-[2px]">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20 ring-1 ring-emerald-400/50 mb-1.5">
                    <Check className="h-6 w-6 text-emerald-400" />
                  </div>
                  <span className="text-xs font-semibold tracking-wide">Copied!</span>
                </div>
              )}
            </button>

            {isInvoiceExpired && (
              <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-background/90 backdrop-blur-sm p-4 text-center">
                <Clock className="h-6 w-6 text-amber-400 mb-2" />
                <p className="text-sm font-semibold text-foreground">Invoice expired</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 mb-3">
                  Generate a fresh invoice to continue.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleGetInvoice}
                  disabled={isLoading}
                  className="gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  {isLoading ? 'Refreshing...' : 'Refresh invoice'}
                </Button>
              </div>
            )}
          </div>

          {!isInvoiceExpired && (
            <span className="text-[11px] text-muted-foreground/55">
              Tap QR code to copy
            </span>
          )}
        </div>

        {isInvoiceExpired ? (
          <Button
            type="button"
            className="w-full"
            onClick={handleGetInvoice}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
            {isLoading ? 'Refreshing invoice...' : 'Refresh invoice'}
          </Button>
        ) : (
          <>
            <div className="flex gap-2">
              <Input
                value={invoice}
                readOnly
                className="font-mono text-[11px] flex-1 min-w-0"
                onClick={(e) => e.currentTarget.select()}
              />
              <Button variant="outline" size="icon" onClick={handleCopy} className="shrink-0" aria-label="Copy Lightning invoice">
                {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>

            <Button variant="outline" className="w-full" asChild>
              <a href={`lightning:${invoice}`}>
                <ExternalLink className="h-4 w-4 mr-2" />
                Open in Wallet
              </a>
            </Button>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-border/40 bg-muted/20 px-3 py-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-muted-foreground/80 min-w-0">
                {paymentVerifyUrl ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin shrink-0 text-amber-400" />
                    <span className="truncate">Waiting for payment...</span>
                  </>
                ) : (
                  <>
                    <Clock className="h-3 w-3 shrink-0 text-muted-foreground/60" />
                    <span className="truncate">Ready to pay</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`tabular-nums font-medium ${isExpiringSoon ? 'text-amber-400' : 'text-muted-foreground/70'}`}>
                  {formatCountdown(remainingSeconds)}
                </span>
                <button
                  type="button"
                  onClick={handleGetInvoice}
                  disabled={isLoading}
                  title="Generate a fresh invoice"
                  aria-label="Refresh invoice"
                  className="inline-flex items-center gap-1 text-muted-foreground/60 hover:text-foreground transition-colors disabled:opacity-40"
                >
                  <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full text-xs text-muted-foreground/60 hover:text-foreground"
              onClick={handlePaid}
            >
              Confirm manually
            </Button>
          </>
        )}

        <button
          type="button"
          onClick={resetInvoiceState}
          className="text-xs text-muted-foreground/50 hover:text-muted-foreground w-full text-center transition-colors"
        >
          Change amount
        </button>
      </div>
    );
  }

  const customUsd = formatUsdFromSats(validAmount, btcPrice);

  return (
    <div className="space-y-4 px-1">
      <ToggleGroup
        type="single"
        value={String(amount)}
        onValueChange={(v) => { if (v) setAmount(parseInt(v, 10)); }}
        className="grid grid-cols-5 gap-1.5"
      >
        {presetAmounts.map((a) => {
          const presetUsd = formatUsdFromSats(a, btcPrice, true);
          return (
            <ToggleGroupItem
              key={a}
              value={String(a)}
              className="h-auto flex-col gap-0.5 px-1 py-2 text-xs font-semibold tabular-nums leading-tight"
            >
              <span>{a >= 1000 ? `${a / 1000}k` : a}</span>
              {presetUsd && (
                <span className="text-[10px] font-normal text-muted-foreground/70">
                  {presetUsd}
                </span>
              )}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>

      <div className="relative">
        <Input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="Custom amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
          className="pr-36 tabular-nums"
        />
        <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs">
          <span className="text-muted-foreground/50">sats</span>
          {customUsd && (
            <>
              <span className="text-muted-foreground/30">·</span>
              <span className="text-amber-400/90 font-medium tabular-nums">
                ≈ {customUsd}
              </span>
            </>
          )}
        </div>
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

const OPEN_DONATE_EVENT = 'citadel-wire:open-donate';

/**
 * Trigger the global Donate modal/sheet from anywhere in the app.
 * Returns true if a mounted DonateButton handled the event; callers can fall
 * back to navigating to `/donate` when false.
 */
export function openDonateModal(): boolean {
  if (typeof window === 'undefined') return false;
  const event = new CustomEvent(OPEN_DONATE_EVENT, { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

export function DonateButton() {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    const handleOpen = (event: Event) => {
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener(OPEN_DONATE_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_DONATE_EVENT, handleOpen);
  }, []);

  if (isMobile) {
    return (
      <>
        <button
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 transition-colors text-[11px] sm:text-xs font-semibold shrink-0"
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
