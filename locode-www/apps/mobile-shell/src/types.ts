import type { ShellMenuEntry, ShellMenuPage } from './menu';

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
  Shell: undefined;
};

export type MenuStackParamList = {
  List: PageListRouteParams;
  Entries: EntryListRouteParams;
  Page: WebViewRouteParams;
};

export type ShellTabParamList = Record<string, MenuTabParams | MoreTabParams | undefined>;

export const MORE_TAB_ROUTE = 'menu:more';

export function menuTabRoute(entry: ShellMenuEntry): string {
  return `menu:${entry.key}`;
}
