import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ChatContext } from './context';
import type { ChatContextValue } from './types';

interface ChatState {
  isOpen: boolean;
  placeId: number | null;
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ChatState>({ isOpen: false, placeId: null });

  const openChat = useCallback((placeId?: number) => {
    setState({ isOpen: true, placeId: placeId ?? null });
  }, []);

  const closeChat = useCallback(() => {
    setState({ isOpen: false, placeId: null });
  }, []);

  const value = useMemo<ChatContextValue>(
    () => ({ isOpen: state.isOpen, placeId: state.placeId, openChat, closeChat }),
    [state.isOpen, state.placeId, openChat, closeChat],
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
