import type { MyGroup } from '../api/types';

export interface GroupNotification {
  groupId: number;
  message: string;
}

export interface GroupToast extends GroupNotification {
  id: number;
}

export interface MyGroupsContextValue {
  groups: MyGroup[];
  totalUnread: number;
  loaded: boolean;
  refresh: () => void;
}
