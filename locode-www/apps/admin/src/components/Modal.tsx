import { message, Modal as AntModal, Skeleton } from 'antd';
import { forwardRef, useImperativeHandle, useState } from 'react';
import type { ModalRef, SmartModalProps } from './types';

const Modal = forwardRef<ModalRef, SmartModalProps>(function Modal(
  { before, after, submit, close, trigger, children, ...restProps },
  ref,
) {
  const [openState, setOpenState] = useState(false);
  const [reading, setReading] = useState(false);
  const [loading, setLoading] = useState(false);

  const open = async (): Promise<void> => {
    const pass = (await before?.()) ?? true;
    if (!pass) {
      return;
    }

    setOpenState(true);
    setReading(false);
    if (after) {
      await after(() => setReading(true));
    } else {
      setReading(true);
    }
  };

  const cancel = async (): Promise<void> => {
    await close?.();
    setOpenState(false);
    setReading(false);
    setLoading(false);
  };

  const ok = async (payload?: unknown): Promise<void> => {
    setLoading(true);
    try {
      const result = await submit?.(payload);
      if (result === false) {
        setLoading(false);
        return;
      }
      await cancel();
    } catch (error: any) {
      setLoading(false);
      message.error(error?.message || '请检查表单项');
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      open,
      ok,
      cancel,
    }),
    [],
  );

  return (
    <>
      {trigger ? (
        <span onClick={() => void open()} style={{ cursor: 'pointer', margin: '0 5px', display: 'inline-block' }}>
          {trigger}
        </span>
      ) : null}
      <AntModal
        centered
        maskClosable={false}
        open={openState}
        confirmLoading={loading}
        onOk={() => void ok()}
        onCancel={() => void cancel()}
        {...restProps}
      >
        {reading ? children : <Skeleton active />}
      </AntModal>
    </>
  );
});

export default Modal;
