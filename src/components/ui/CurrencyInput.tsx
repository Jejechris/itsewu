"use client";

interface CurrencyInputProps {
  value: string;
  onChange: (rawNumericString: string) => void;
  placeholder?: string;
  size?: "sm" | "md" | "lg";
  autoFocus?: boolean;
  required?: boolean;
  id?: string;
  className?: string;
}

function formatThousands(digits: string): string {
  if (!digits) return "";
  const cleaned = digits.replace(/^0+(?=\d)/, "");
  return cleaned.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function CurrencyInput({
  value,
  onChange,
  placeholder = "0",
  size = "md",
  autoFocus = false,
  required = false,
  id,
  className = "",
}: CurrencyInputProps) {
  const digitsOnly = value.replace(/\D/g, "");
  const displayValue = formatThousands(digitsOnly);

  const sizeStyles =
    size === "lg"
      ? {
          wrap: "rounded-xl",
          prefix: "pl-4 pr-2 text-lg font-medium text-[var(--ink-muted)]",
          input: "py-3.5 pr-4 text-2xl font-semibold",
        }
      : size === "sm"
      ? {
          wrap: "rounded-lg",
          prefix: "pl-3 pr-1.5 text-xs font-medium text-[var(--ink-muted)]",
          input: "py-1.5 pr-3 text-xs font-medium",
        }
      : {
          wrap: "rounded-xl",
          prefix: "pl-3.5 pr-2 text-sm font-medium text-[var(--ink-muted)]",
          input: "py-2.5 pr-3.5 text-sm font-medium",
        };

  return (
    <div
      className={`flex items-center border border-[var(--border-default)] bg-[var(--bg-surface)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/15 transition ${sizeStyles.wrap} ${className}`}
    >
      <span className={`select-none shrink-0 ${sizeStyles.prefix}`}>Rp</span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        required={required}
        value={displayValue}
        placeholder={placeholder}
        onChange={(e) => {
          const nextDigits = e.target.value.replace(/\D/g, "");
          onChange(nextDigits);
        }}
        className={`w-full min-w-0 bg-transparent text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] tabular-nums outline-none focus:outline-none focus-visible:outline-none ${sizeStyles.input}`}
      />
    </div>
  );
}
