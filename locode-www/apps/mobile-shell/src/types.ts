import type { ShellMenuEntry, ShellMenuPage } from './menu';
import type { NavigatorScreenParams } from '@react-navigation/native';
import type { ChatRoutes } from './im/screens';

export interface WebViewRouteParams {
  pageId: string;
  title: string;
}

export interface PageListRouteParams {
  title: string;
  pages: ShellMenuPage[];
}

export interface EntryListRouteParams {
  entries: ShellMenuEntry[];
}

export interface MenuTabParams {
  entry: ShellMenuEntry;
}

export interface MoreTabParams {
  entries: ShellMenuEntry[];
}

export type RootStackParamList = {
  Settings: undefined;
  Login: undefined;
  Shell: NavigatorScreenParams<ShellTabParamList> | undefined;
};

export type MenuStackParamList = {
  List: PageListRouteParams;
  Entries: EntryListRouteParams;
  Page: WebViewRouteParams;
};

export type ShellTabParamList = Record<
  string,
  MenuTabParams | MoreTabParams | NavigatorScreenParams<ChatRoutes> | undefined
>;

export const HOME_TAB_ROUTE = 'shell:home';
export const MORE_TAB_ROUTE = 'menu:more';
export const PROFILE_TAB_ROUTE = 'shell:profile';
export const CHAT_TAB_ROUTE = 'shell:chat';

export function menuTabRoute(entry: ShellMenuEntry): string {
  return `menu:${entry.key}`;
}
