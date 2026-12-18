import { useEffect, useRef, useState } from 'react';

function calcSecondsLeft(expiresAt) {
  if (!expiresAt) return 0;
  const diff = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
  return Math.max(0, diff);
}

export function HoldCountdownTimer({ expiresAt, onExpire }) {
  const [secondsLeft, setSecondsLeft] = useState(() => calcSecondsLeft(expiresAt));
  const expiredFiredRef = useRef(false);

  useEffect(() => {
    expiredFiredRef.current = false;
    const timer = setInterval(() => {
      const next = calcSecondsLeft(expiresAt);
      setSecondsLeft(next);
      if (next === 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        clearInterval(timer);
        if (onExpire) onExpire();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [expiresAt, onExpire]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <span className={`status-pill ${secondsLeft > 0 ? 'status-pending' : 'status-cancelled'}`}>
      {secondsLeft > 0 ? `Hold expires in ${mins}:${secs}` : 'Hold expired'}
    </span>
  );
}
