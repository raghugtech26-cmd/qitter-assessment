import { useEffect, useState } from 'react';

export function useSSE() {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<string | null>(null);

  useEffect(() => {
    const eventSource = new EventSource('http://localhost:3001/api/events');

    eventSource.onopen = () => {
      setConnected(true);
    };

    eventSource.onmessage = (event) => {
      setLastEvent(event.data);
      // You can dispatch custom events here if needed
      window.dispatchEvent(new CustomEvent('qitter-update', { detail: event.data }));
    };

    eventSource.onerror = () => {
      setConnected(false);
    };

    return () => {
      eventSource.close();
    };
  }, []);

  return { connected, lastEvent };
}