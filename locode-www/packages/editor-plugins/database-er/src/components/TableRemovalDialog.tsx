import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal } from 'antd';
import { erText, useErLocale } from '../i18n';

export interface TableRemovalCheck {
  fingerprint?: string;
  blockedReason?: string;
}

export function TableRemovalDialog({
  tableName,
  preview,
  remove,
  removeFromDesign,
  onClose,
}: {
  tableName: string;
  preview(): Promise<TableRemovalCheck>;
  remove(fingerprint: string): Promise<void>;
  removeFromDesign(): Promise<void>;
  onClose(): void;
}) {
  useErLocale();
  const [check, setCheck] = useState<TableRemovalCheck>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [revision, setRevision] = useState(0);
  const active = useRef(true);
  const inFlight = useRef(false);
  const previewRef = useRef(preview);
  previewRef.current = preview;
  const read = useRef<{ revision: number; promise: Promise<TableRemovalCheck> } | undefined>(
    undefined,
  );
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setCheck(undefined);
    setError('');
    if (read.current?.revision !== revision) {
      read.current = { revision, promise: Promise.resolve().then(() => previewRef.current()) };
    }
    void read.current.promise
      .then((value) => {
        if (current) setCheck(value);
      })
      .catch((cause) => {
        if (current) setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [revision]);

  const run = async (work: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setDeleting(true);
    setError('');
    try {
      await work();
      if (active.current) onClose();
    } catch (cause) {
      if (active.current) {
        setCheck(undefined);
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      inFlight.current = false;
      if (active.current) setDeleting(false);
    }
  };
  return (
    <Modal
      open
      title={erText('ui.deleteTableConfirmTitle', { table: tableName })}
      onCancel={() => {
        if (!deleting) onClose();
      }}
      closable={!deleting}
      maskClosable={!deleting}
      keyboard={!deleting}
      footer={[
        <Button key="cancel" disabled={deleting} onClick={onClose}>
          {erText('ui.cancel')}
        </Button>,
        <Button
          key="refresh"
          disabled={loading || deleting}
          onClick={() => setRevision((n) => n + 1)}
        >
          {erText('ui.retry')}
        </Button>,
        ...(check?.blockedReason
          ? [
              <Button key="remove" disabled={deleting} onClick={() => void run(removeFromDesign)}>
                {erText('ui.removeTableFromDesignOnly')}
              </Button>,
            ]
          : []),
        <Button
          key="delete"
          type="primary"
          danger
          loading={deleting}
          disabled={loading || !check?.fingerprint || Boolean(check.blockedReason)}
          onClick={() => {
            if (check?.fingerprint) void run(() => remove(check.fingerprint!));
          }}
        >
          {erText('ui.deleteTablePermanently')}
        </Button>,
      ]}
    >
      <p>{erText('ui.deleteTableConfirmDescription')}</p>
      {loading && <p role="status">{erText('ui.deleteTableChecking')}</p>}
      {check?.blockedReason && <Alert type="warning" showIcon message={check.blockedReason} />}
      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
          description={erText('ui.deleteTableFailureHint')}
        />
      )}
    </Modal>
  );
}
