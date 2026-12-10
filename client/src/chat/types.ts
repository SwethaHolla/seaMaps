export interface ChatContextValue {
  isOpen: boolean;
  placeId: number | null;
  openChat: (placeId?: number) => void;
  closeChat: () => void;
}
