import { createContext, useContext } from 'react';
import type { MyGroupsContextValue } from './types';

const EMPTY_MY_GROUPS: MyGroupsContextValue = {
  groups: [],
  totalUnread: 0,
  loaded: true,
  refresh: () => undefined,
};

export const MyGroupsContext = createContext<MyGroupsContextValue>(EMPTY_MY_GROUPS);

export function useMyGroups(): MyGroupsContextValue {
  return useContext(MyGroupsContext);
}
