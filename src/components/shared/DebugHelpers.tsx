import React from 'react';
import { useAppContext } from '../../context/AppContext';

const DebugHelpers: React.FC = () => {
  const { state, dispatch } = useAppContext();

  const checkMic = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach(t => t.stop());
      alert('Microphone permission: granted');
    } catch (e: any) {
      alert('Microphone permission: ' + (e?.message || String(e)));
    }
  };

  const forceReminder = () => {
    const r = { id: 'dbg-' + Date.now(), title: 'Debug Reminder', time: new Date().toLocaleTimeString().slice(0,5), completed: false, icon: 'medication', notified: false } as any;
    dispatch({ type: 'ADD_REMINDER', payload: r });
    // Dispatch a REMINDER_TRIGGERED to force UI update
    dispatch({ type: 'REMINDER_TRIGGERED', payload: r.id } as any);
    alert('Forced reminder added: open Patient view to see the banner');
  };

  if (!state.devMode) return null;

  return (
    <div className="fixed left-4 bottom-4 z-50 p-2 bg-slate-900/80 rounded shadow-md">
      <div className="flex flex-col gap-2">
        <button onClick={checkMic} className="px-3 py-1 bg-slate-700 rounded text-sm">Check Mic Permission</button>
        <button onClick={forceReminder} className="px-3 py-1 bg-yellow-600 rounded text-sm">Force Reminder</button>
      </div>
    </div>
  );
};

export default DebugHelpers;
