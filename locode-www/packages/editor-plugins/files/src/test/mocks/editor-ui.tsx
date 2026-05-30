import React from 'react';

export function FloatingTooltip({
  children,
  label,
}: {
  children: (triggerProps: Record<string, unknown>) => React.ReactNode;
  label: string;
}) {
  return <>{children({ title: label })}</>;
}

export function TooltipButton({
  children,
  label,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}

export function useDialog() {
  return {
    confirm: async () => true,
    DialogPortal: <></>,
  };
}
