import { message, Modal as AntModal, Skeleton } from 'antd';
import {
  Children,
  forwardRef,
  isValidElement,
  useImperativeHandle,
  useMemo,
  useState,
  type MouseEvent,
} from 'react';
import type { ModalRef, SmartModalProps } from './types';

function normalizeChildKey(key: string): string {
  return key.replace(/^\.\$/, '').replace(/^\./, '');
}

function formatError(error: any): string {
  const errorFields = error?.errorFields as Array<{ errors?: string[] }> | undefined;
  const messages = errorFields?.flatMap((item) => item.errors ?? []).filter(Boolean);
  return messages?.length ? messages.join('、') : error?.message || '请检查表单项';
}

const Modal = forwardRef<ModalRef, SmartModalProps>(function Modal(
  { before, after, submit, close, children, title, footer, modalRender, ...restProps },
  ref,
) {
  const [openState, setOpenState] = useState(false);
  const [reading, setReading] = useState(false);
  const [loading, setLoading] = useState(false);

  const modalChildren = useMemo(() => {
    const body: React.ReactNode[] = [];
    let trigger: React.ReactNode = null;
    let titleNode: React.ReactNode = null;
    let footerNode: React.ReactNode = null;

    Children.toArray(children).forEach((child) => {
      if (!isValidElement(child) || child.key === null) {
        body.push(child);
        return;
      }

      const key = normalizeChildKey(String(child.key));
      if (key === 'trigger' || key === 'icon') {
        trigger = child;
      } else if (key === 'title') {
        titleNode = child;
      } else if (key === 'footer') {
        footerNode = child;
      } else {
        body.push(child);
      }
    });

    return { body, footerNode, titleNode, trigger };
  }, [children]);

  const read = (): void => {
    window.setTimeout(() => setReading(true));
  };

  const open = async (): Promise<void> => {
    const passed = (await before?.()) ?? true;
    if (!passed) return;

    setOpenState(true);
    setReading(false);

    if (after) {
      await after(read);
    } else {
      read();
    }
  };

  const cancel = async (): Promise<void> => {
    await new Promise<void>((resolve, reject) => {
      window.setTimeout(() => {
        setOpenState(false);
        setReading(false);
        setLoading(false);
        try {
          Promise.resolve(close?.()).then(resolve, reject);
        } catch (error) {
          reject(error);
        }
      });
    });
  };

  const ok = async (payload?: unknown): Promise<void> => {
    setLoading(true);
    try {
      const result = (await submit?.(payload)) ?? true;
      if (!result) {
        setLoading(false);
        return;
      }
      await cancel();
    } catch (error) {
      setLoading(false);
      message.error(formatError(error));
    }
  };

  const stopModalClick = (event: MouseEvent<HTMLDivElement>): void => {
    event.stopPropagation();
  };


  const handleCancel = (event?: unknown): void => {
    const maybeEvent = event as { preventDefault?: () => void; stopPropagation?: () => void } | undefined;
    maybeEvent?.preventDefault?.();
    maybeEvent?.stopPropagation?.();
    void cancel();
  };
  const renderModal: NonNullable<SmartModalProps['modalRender']> = (node) => {
    const modalNode = modalRender ? modalRender(node) : node;
    return (
      <div onClick={stopModalClick}>
        {modalNode}
      </div>
    );
  };

  useImperativeHandle(ref, () => ({ cancel, ok, open }), [before, after, submit, close]);

  return (
    <>
      {modalChildren.trigger ? (
        <span
          className="open_span"
          onClick={(event) => {
            event.stopPropagation();
            void open();
          }}
          style={{ cursor: 'pointer', display: 'flex' }}
        >
          {modalChildren.trigger}
        </span>
      ) : null}
      <AntModal
        centered
        mask={{ blur: true, closable: false }}
        open={openState}
        confirmLoading={loading}
        onOk={() => void ok()}
        onCancel={handleCancel}
        modalRender={renderModal}
        {...restProps}
        {...(modalChildren.titleNode ? { title: modalChildren.titleNode } : { title })}
        {...(modalChildren.footerNode ? { footer: modalChildren.footerNode } : { footer })}
      >
        {reading ? modalChildren.body : <Skeleton active />}
      </AntModal>
    </>
  );
});

export default Modal;



