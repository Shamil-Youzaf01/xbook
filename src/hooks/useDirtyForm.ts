import { useEffect, useId } from 'react';
import { reportEditorDirty } from '../utils/storage';

export function useDirtyForm(dirty: boolean) {
  const id = useId();
  useEffect(() => {
    reportEditorDirty(id, dirty);
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { reportEditorDirty(id, false); window.removeEventListener('beforeunload', warn); };
  }, [id, dirty]);
}
