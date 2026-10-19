import React from 'react';
import { createPortal } from 'react-dom';

export type FloatingTooltipPlacement = 'top' | 'right' | 'bottom' | 'left';

export interface FloatingTooltipTriggerProps {
  'aria-describedby'?: string | undefined;
  onFocus: React.FocusEventHandler<HTMLElement>;
  onBlur: React.FocusEventHandler<HTMLElement>;
  onMouseEnter: React.MouseEventHandler<HTMLElement>;
  onMouseLeave: React.MouseEventHandler<HTMLElement>;
}

interface FloatingTooltipPosition {
  left: number;
  top: number;
}

interface FloatingTooltipProps {
  label: React.ReactNode;
  children: (props: FloatingTooltipTriggerProps) => React.ReactNode;
  placement?: FloatingTooltipPlacement | undefined;
  offset?: number | undefined;
  disabled?: boolean | undefined;
}

export function FloatingTooltip({
  label,
  children,
  placement = 'bottom',
  offset = 8,
  disabled = false,
}: FloatingTooltipProps) {
  const tooltipId = React.useId();
  const tooltipRef = React.useRef<HTMLDivElement>(null);
  const [tooltipPosition, setTooltipPosition] = React.useState<FloatingTooltipPosition | null>(
    null,
  );

  React.useLayoutEffect(() => {
    if (!tooltipPosition || !tooltipRef.current) {
      return;
    }
    const rect = tooltipRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const margin = 8;
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - margin - rect.width));
    const top = Math.max(margin, Math.min(rect.top, window.innerHeight - margin - rect.height));
    const shiftX = left - rect.left;
    const shiftY = top - rect.top;
    if (Math.abs(shiftX) > 0.5 || Math.abs(shiftY) > 0.5) {
      setTooltipPosition({
        left: tooltipPosition.left + shiftX,
        top: tooltipPosition.top + shiftY,
      });
    }
  }, [label, placement, tooltipPosition]);

  const showTooltip = React.useCallback(
    (target: HTMLElement) => {
      if (disabled || !label) {
        return;
      }
      const rect = target.getBoundingClientRect();
      if (placement === 'top') {
        setTooltipPosition({ left: rect.left + rect.width / 2, top: rect.top - offset });
        return;
      }
      if (placement === 'right') {
        setTooltipPosition({ left: rect.right + offset, top: rect.top + rect.height / 2 });
        return;
      }
      if (placement === 'left') {
        setTooltipPosition({ left: rect.left - offset, top: rect.top + rect.height / 2 });
        return;
      }
      setTooltipPosition({ left: rect.left + rect.width / 2, top: rect.bottom + offset });
    },
    [disabled, label, offset, placement],
  );

  const hideTooltip = React.useCallback(() => {
    setTooltipPosition(null);
  }, []);

  const triggerProps: FloatingTooltipTriggerProps = {
    'aria-describedby': tooltipPosition ? tooltipId : undefined,
    onFocus: (event) => showTooltip(event.currentTarget),
    onBlur: hideTooltip,
    onMouseEnter: (event) => showTooltip(event.currentTarget),
    onMouseLeave: hideTooltip,
  };

  return (
    <>
      {children(triggerProps)}
      {tooltipPosition && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={tooltipRef}
              id={tooltipId}
              className="canvas-floating-tooltip pointer-events-none fixed z-[1200] rounded border border-border-ide bg-bg-panel px-2 py-1 text-[13px] text-text-primary shadow-md"
              role="tooltip"
              style={{
                left: tooltipPosition.left,
                top: tooltipPosition.top,
                boxSizing: 'border-box',
                width: 'max-content',
                maxWidth: 'calc(100vw - 16px)',
                maxHeight: 'calc(100vh - 16px)',
                whiteSpace: 'normal',
                overflowWrap: 'anywhere',
                overflow: 'hidden',
                transform: getTooltipTransform(placement),
              }}
            >
              {label}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function getTooltipTransform(placement: FloatingTooltipPlacement): string {
  if (placement === 'top') {
    return 'translate(-50%, -100%)';
  }
  if (placement === 'right') {
    return 'translateY(-50%)';
  }
  if (placement === 'left') {
    return 'translate(-100%, -50%)';
  }
  return 'translateX(-50%)';
}

type TooltipButtonProps = Omit<React.ComponentPropsWithoutRef<'button'>, 'title'> & {
  label: string;
  tooltipLabel?: React.ReactNode | undefined;
  tooltipPlacement?: FloatingTooltipPlacement | undefined;
  wrapperClassName?: string | undefined;
};

export const TooltipButton = React.forwardRef<HTMLButtonElement, TooltipButtonProps>(
  function TooltipButton(
    {
      label,
      tooltipLabel,
      tooltipPlacement = 'bottom',
      wrapperClassName = 'inline-flex',
      disabled,
      onFocus,
      onBlur,
      onMouseEnter,
      onMouseLeave,
      children,
      ...buttonProps
    },
    ref,
  ) {
    return (
      <FloatingTooltip label={tooltipLabel ?? label} placement={tooltipPlacement}>
        {(triggerProps) => {
          const button = (
            <button
              type="button"
              {...buttonProps}
              ref={ref}
              disabled={disabled}
              aria-label={buttonProps['aria-label'] ?? label}
              onFocus={composeEventHandlers(onFocus, triggerProps.onFocus)}
              onBlur={composeEventHandlers(onBlur, triggerProps.onBlur)}
              onMouseEnter={composeEventHandlers(onMouseEnter, triggerProps.onMouseEnter)}
              onMouseLeave={composeEventHandlers(onMouseLeave, triggerProps.onMouseLeave)}
              aria-describedby={triggerProps['aria-describedby']}
            >
              {children}
            </button>
          );

          if (!disabled) {
            return button;
          }

          return (
            <span className={wrapperClassName} {...triggerProps}>
              {button}
            </span>
          );
        }}
      </FloatingTooltip>
    );
  },
);

function composeEventHandlers<EventType>(
  userHandler: ((event: EventType) => void) | undefined,
  tooltipHandler: ((event: EventType) => void) | undefined,
): (event: EventType) => void {
  return (event) => {
    userHandler?.(event);
    tooltipHandler?.(event);
  };
}
