import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText, OntologyUiError, ontologyErrorText } from './i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { record } from './model-graph';
import type {
  OntologyPositions,
  OntologySession,
  OntologyViewState,
  OntologyViewport,
} from './session-store';

export function readOntologyLayout(value: unknown) {
  if (!record(value)) return undefined;
  const source = value.version === 2 ? value.positions : value;
  if (!record(source)) return undefined;
  const positions: OntologyPositions = {};
  Object.entries(source).forEach(([id, position]) => {
    if (
      record(position) &&
      typeof position.x === 'number' &&
      Number.isFinite(position.x) &&
      typeof position.y === 'number' &&
      Number.isFinite(position.y)
    )
      positions[id] = { x: position.x, y: position.y };
  });
  const viewports: OntologyViewState['viewports'] = {};
  if (record(value.viewports))
    for (const layer of ['all', 'objects', 'actions', 'policies'] as const) {
      const viewport = value.viewports[layer];
      if (
        record(viewport) &&
        ['x', 'y', 'zoom'].every(
          (key) => typeof viewport[key] === 'number' && Number.isFinite(viewport[key]),
        ) &&
        Number(viewport.zoom) > 0
      )
        viewports[layer] = viewport as OntologyViewport;
    }
  if (!viewports.all && viewports.objects) viewports.all = viewports.objects;
  return { positions, viewports };
}

export function useModelLayout(
  session: OntologySession,
  persistence?: PluginPersistenceService,
  key?: string,
) {
  const [status, setStatus] = useState<Error | string>('');
  const [error, setError] = useState<Error | string>('');
  const [loaded, setLoaded] = useState(false);
  const revision = useRef(0);
  const readGesture = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queue = useRef(Promise.resolve());
  const mounted = useRef(true);
  const save = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (!persistence || !key) return;
    const { positions, viewports } = session.get();
    const version = revision.current;
    if (mounted.current) setStatus(new OntologyUiError('useModelLayout.save.savingLayout'));
    queue.current = queue.current
      .catch(() => {})
      .then(() => persistence.setJSON('ontology-layout', key, { version: 2, positions, viewports }))
      .then(() => {
        if (mounted.current && version === revision.current) {
          setStatus(new OntologyUiError('useModelLayout.save.layoutSavedAutomatically'));
          setError('');
        }
      })
      .catch((cause) => {
        if (mounted.current) {
          setStatus('');
          setError(
            new OntologyUiError('layout.saveFailed', {
              reason:
                cause instanceof Error ? cause : new OntologyUiError('layout.storageUnavailable'),
            }),
          );
        }
      });
  }, [persistence, key, session]);
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    mounted.current = true;
    let active = true;
    if (!persistence || !key) {
      setLoaded(true);
      return;
    }
    const version = revision.current;
    const gesture = readGesture.current;
    void persistence
      .getJSON('ontology-layout', key)
      .then((value) => {
        if (
          !active ||
          revision.current !== version ||
          readGesture.current !== gesture ||
          Object.keys(session.get().positions).length ||
          Object.keys(session.get().viewports).length
        )
          return;
        const layout = readOntologyLayout(value);
        if (layout) session.update(layout);
      })
      .catch(() => {
        if (active)
          setError(
            new OntologyUiError('useModelLayout.useModelLayout.failedToLoadTheLocalLayoutAdjustIt'),
          );
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [persistence, key, session]);
  useEffect(
    () => () => {
      mounted.current = false;
      if (timer.current) {
        clearTimeout(timer.current);
        saveRef.current();
      }
    },
    [],
  );
  const changed = useCallback(
    (patch: Partial<OntologyViewState>) => {
      revision.current++;
      session.update(patch);
      clearTimeout(timer.current);
      timer.current = setTimeout(save, 500);
    },
    [session, save],
  );
  // Mark the gesture before async storage resolves, not just when the drag ends.
  const touch = useCallback(() => {
    readGesture.current++;
  }, []);
  return {
    changed,
    touch,
    save,
    status: ontologyErrorText(status),
    error: ontologyErrorText(error),
    loaded,
  };
}
