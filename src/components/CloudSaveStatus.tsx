import { useSyncExternalStore } from 'react';
import { retryCloudSaves, subscribeSync, syncSnapshot } from '../utils/storage';

export function CloudSaveStatus() {
  const states = JSON.parse(useSyncExternalStore(subscribeSync, syncSnapshot));
  const failure = states.some((state: { phase: string }) => ['error', 'conflict'].includes(state.phase));
  const pending = states.some((state: { phase: string }) => ['pending', 'saving'].includes(state.phase));
  const editing = states.some((state: { phase: string }) => state.phase === 'editing');
  const time = states.map((state: { time?: string }) => state.time).filter(Boolean).sort().at(-1);
  return <div className={'cloud-save-status ' + (failure ? 'save-error' : pending || editing ? 'save-pending' : 'save-complete')} role="status"><span className="save-dot" /><span>{failure ? 'Changes need attention' : editing ? 'Unsaved form — save details' : pending ? 'Saving to cloud…' : time ? `Saved ${new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Cloud connected'}</span>{failure && <button type="button" onClick={retryCloudSaves}>Retry</button>}</div>;
}
