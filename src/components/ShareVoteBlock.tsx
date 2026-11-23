import { useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { buildShareVoteUrl } from '../utils/validation';
import { APP_TITLE, CAMPUS_SHORT_NAME } from '../utils/constants';

interface ShareVoteBlockProps {
  referralCode?: string;
  compact?: boolean;
}

export function ShareVoteBlock({ referralCode = '', compact = false }: ShareVoteBlockProps) {
  const [copiedMode, setCopiedMode] = useState<'link' | 'invite' | null>(null);
  const [fallbackText, setFallbackText] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const cleanReferral = referralCode.trim().toUpperCase();
  const shareUrl = buildShareVoteUrl(
    origin,
    cleanReferral,
    import.meta.env.VITE_PUBLIC_APP_URL as string | undefined
  );

  const shareText = `I just voted on ${APP_TITLE} (${CAMPUS_SHORT_NAME}). Share your vote here: ${shareUrl}`;

  async function copyToClipboard(text: string, mode: 'link' | 'invite') {
    setFallbackText(null);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedMode(mode);
        window.setTimeout(() => setCopiedMode(null), 2200);
        return;
      }
    } catch {
      // Fall through to execCommand fallback
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) {
        setCopiedMode(mode);
        window.setTimeout(() => setCopiedMode(null), 2200);
        return;
      }
    } catch {
      // Fall through to manual copy prompt
    }

    setFallbackText(shareUrl);
  }

  async function handleShareWithFriend() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${APP_TITLE} — ${CAMPUS_SHORT_NAME}`,
          text: `Vote on ${APP_TITLE} (${CAMPUS_SHORT_NAME}):`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }
    await copyToClipboard(shareText, 'invite');
  }

  return (
    <div
      data-testid="share-vote-block"
      className={`mt-5 rounded-xl border border-neutral-200 bg-[#FAFAFA] text-left ${
        compact ? 'p-4' : 'p-4 sm:p-5 max-w-lg mx-auto'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-sm sm:text-base font-bold text-[#111111]">
            Share the link with your friend
          </p>
          <p className="mt-0.5 text-xs text-neutral-600">
            {cleanReferral
              ? 'Send this referral voting link to your SRM University-AP friends so votes count toward the same referral.'
              : 'Send this voting link to your SRM University-AP friends so their voice counts too.'}
          </p>
        </div>
        {cleanReferral && (
          <span
            data-testid="share-referral-code"
            className="text-[11px] font-mono font-semibold text-[#FC8019] shrink-0"
          >
            Ref: {cleanReferral}
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2">
        <input
          type="text"
          readOnly
          value={shareUrl}
          aria-label="Voting share link"
          onFocus={(e) => e.currentTarget.select()}
          className="flex-1 min-w-0 px-3 py-2 text-xs font-mono text-neutral-700 bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-[#FC8019]"
        />

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void copyToClipboard(shareUrl, 'link')}
            data-testid="share-copy-link-btn"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-300 bg-white hover:border-[#111111] text-xs font-semibold text-[#111111] transition-colors whitespace-nowrap"
          >
            {copiedMode === 'link' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleShareWithFriend()}
            data-testid="share-friend-btn"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FC8019] hover:bg-[#E06808] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {copiedMode === 'invite' ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Invite Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share to Friend</span>
              </>
            )}
          </button>
        </div>
      </div>

      {fallbackText && (
        <p className="mt-2 text-[11px] text-neutral-600 font-mono break-all">
          Select and copy: {fallbackText}
        </p>
      )}
    </div>
  );
}
