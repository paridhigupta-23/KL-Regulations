import React, { useEffect } from 'react';
import { AlertCircle, X } from 'lucide-react';

// ---------- Buttons ----------

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[#C98F9D] text-[#111116] hover:bg-[#D9A6B1] disabled:bg-[#282833] disabled:text-[#7E7884] font-medium',
  secondary:
    'bg-[#20202A] text-[#F4F0F1] border border-[#34313B] hover:bg-[#282833] hover:border-[#4B4655] disabled:opacity-50 font-medium',
  ghost:
    'bg-transparent text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#20202A] disabled:opacity-50 font-medium',
  danger:
    'bg-[#C97878]/12 text-[#F4F0F1] border border-[#C97878]/40 hover:bg-[#C97878]/20 disabled:opacity-50 font-medium',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[12.5px] rounded-lg gap-1.5',
  md: 'h-10 px-4 text-[13.5px] rounded-lg gap-2',
  lg: 'h-11 px-5 text-[14px] rounded-lg gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
    {...props}
  >
    {children}
  </button>
);

// ---------- Form Inputs ----------

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className = '',
  ...props
}) => (
  <input
    className={`w-full h-10 px-3.5 rounded-lg bg-[#111116] border border-[#34313B] text-[13.5px] text-[#F4F0F1] placeholder:text-[#7E7884] focus:border-[#C98F9D] focus:outline-none transition-colors ${className}`}
    {...props}
  />
);

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className = '',
  ...props
}) => (
  <textarea
    className={`w-full px-3.5 py-2.5 rounded-lg bg-[#111116] border border-[#34313B] text-[13.5px] text-[#F4F0F1] placeholder:text-[#7E7884] focus:border-[#C98F9D] focus:outline-none transition-colors ${className}`}
    {...props}
  />
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <select
    className={`h-10 px-3 rounded-lg bg-[#111116] border border-[#34313B] text-[13px] text-[#F4F0F1] focus:border-[#C98F9D] focus:outline-none transition-colors cursor-pointer ${className}`}
    {...props}
  >
    {children}
  </select>
);

// ---------- Segmented Filter Tabs (Interactive Controls Only) ----------

interface SegmentedTabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SegmentedTabsProps<T extends string> {
  options: Array<SegmentedTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 p-1 rounded-lg bg-[#17171F] border border-[#34313B] overflow-x-auto max-w-full ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`h-8 px-3 rounded-md text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
              active
                ? 'bg-[#282833] text-[#F4F0F1]'
                : 'text-[#A8A1AA] hover:text-[#F4F0F1]'
            }`}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span className={active ? 'ml-1.5 text-[#C98F9D]' : 'ml-1.5 text-[#7E7884]'}>
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------- Surface Panel (Single Elevation, Zero Nested Borders) ----------

interface PanelProps {
  children: React.ReactNode;
  className?: string;
  tone?: 'surface' | 'sidebar' | 'elevated';
}

export const Panel: React.FC<PanelProps> = ({
  children,
  className = '',
  tone = 'surface',
}) => {
  const bg =
    tone === 'sidebar'
      ? 'bg-[#17171F]'
      : tone === 'elevated'
      ? 'bg-[#282833]'
      : 'bg-[#20202A]';
  return (
    <div className={`${bg} border border-[#34313B] rounded-xl ${className}`}>
      {children}
    </div>
  );
};

// ---------- Unboxed Status Indicator (Color + Icon/Text, Never Color Alone) ----------

export type StatusTone = 'ok' | 'warn' | 'err' | 'muted' | 'accent';

const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  ok: 'text-[#7FA88C]',
  warn: 'text-[#C8A26A]',
  err: 'text-[#C97878]',
  muted: 'text-[#A8A1AA]',
  accent: 'text-[#C98F9D]',
};

export const StatusLabel: React.FC<{
  tone: StatusTone;
  children: React.ReactNode;
  mono?: boolean;
  className?: string;
}> = ({ tone, children, mono = false, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap ${
      mono ? 'font-mono tabular-nums' : ''
    } ${STATUS_TONE_CLASS[tone]} ${className}`}
  >
    {children}
  </span>
);

// ---------- Skeleton Loader ----------

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-16' }) => (
  <div
    aria-hidden="true"
    className={`bg-[#20202A] border border-[#34313B]/60 rounded-xl animate-pulse ${className}`}
  />
);

// ---------- Empty & Error States ----------

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <div className="py-12 px-6 text-center flex flex-col items-center">
    {icon && <div className="mb-3 text-[#7E7884]">{icon}</div>}
    <h3 className="text-[15px] font-semibold text-[#F4F0F1]">{title}</h3>
    <p className="mt-1.5 text-[13.5px] text-[#A8A1AA] max-w-[440px] leading-relaxed">
      {description}
    </p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const ErrorBanner: React.FC<{
  message: string;
  onRetry?: () => void;
  className?: string;
}> = ({ message, onRetry, className = '' }) => (
  <div
    role="alert"
    className={`px-4 py-3 rounded-lg bg-[#C97878]/10 border border-[#C97878]/35 text-[13px] text-[#F4F0F1] flex items-center justify-between gap-3 ${className}`}
  >
    <div className="flex items-start gap-2.5 min-w-0">
      <AlertCircle className="w-4 h-4 text-[#C97878] shrink-0 mt-0.5" aria-hidden="true" />
      <span className="leading-relaxed">{message}</span>
    </div>
    {onRetry && (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    )}
  </div>
);

// ---------- Accessible Modal / Confirmation Dialog ----------

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-[520px]',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} bg-[#20202A] border border-[#34313B] rounded-xl overflow-hidden`}
      >
        <div className="px-6 py-4 border-b border-[#34313B] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold text-[#F4F0F1] leading-snug">{title}</h2>
            {subtitle && <p className="text-[13px] text-[#A8A1AA] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="w-8 h-8 rounded-lg text-[#A8A1AA] hover:text-[#F4F0F1] hover:bg-[#282833] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}) => (
  <Dialog open={open} onClose={onCancel} title={title} maxWidthClass="max-w-[420px]">
    <p className="text-[13.5px] text-[#A8A1AA] leading-relaxed">{description}</p>
    <div className="mt-6 flex items-center justify-end gap-2.5">
      <Button variant="secondary" size="sm" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant={destructive ? 'danger' : 'primary'} size="sm" onClick={onConfirm}>
        {confirmLabel}
      </Button>
    </div>
  </Dialog>
);
