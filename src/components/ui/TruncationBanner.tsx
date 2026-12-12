'use client';

/** Pass the actual row cap used by the current list query. */
import { AlertTriangle } from 'lucide-react';
import { useTranslations } from 'next-intl';


interface Props {
    truncated: boolean;
    /** Override the displayed cap value if a list uses a different limit. */
    cap: number;
    /**
     * The sentence after the cap. Defaults to "refine your filters", which is
     * wrong on a page that has none: such a page names its own narrowing
     * control here, or passes `false` when it has nothing to offer.
     */
    hint?: string | false;
}

export function TruncationBanner({ truncated, cap, hint }: Props) {
    if (!truncated) return null;
    return <TruncationBannerNotice cap={cap} hint={hint} />;
}

function TruncationBannerNotice({ cap, hint }: { cap: number; hint?: string | false }) {
    // The message formats the cap for the viewer's locale (`{cap, number}`:
    // "5,000" / "5000"), so the banner needs no `useFormatter` — page tests
    // that mock next-intl with `useTranslations` alone still render it.
    const t = useTranslations('common.truncationBanner');
    return (
        <div
            role="status"
            aria-live="polite"
            data-testid="list-truncation-banner"
            className="mb-3 flex items-start gap-compact rounded-md border border-border-warning bg-bg-warning px-3 py-2 text-sm text-content-warning"
        >
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-content-warning" aria-hidden="true" />
            <div>
                <span className="font-medium">
                    {t('showingFirst', { cap })}
                </span>
                {hint !== false && (
                    <>
                        {' '}
                        <span className="text-content-muted">{hint ?? t('refine')}</span>
                    </>
                )}
            </div>
        </div>
    );
}
