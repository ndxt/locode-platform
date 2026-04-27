export interface ComponentQuickInsertPostAction {
  type: 'event-assist';
  inspectorTabId: 'events';
  eventName: string;
}

const COMPONENT_POST_ACTIONS: Record<string, ComponentQuickInsertPostAction> = {
  Button: {
    type: 'event-assist',
    inspectorTabId: 'events',
    eventName: 'onClick',
  },
};

export function getComponentQuickInsertPostAction(
  componentType: string,
): ComponentQuickInsertPostAction | undefined {
  return COMPONENT_POST_ACTIONS[componentType];
}

export function hasComponentQuickInsertPostAction(componentType: string): boolean {
  return Boolean(getComponentQuickInsertPostAction(componentType));
}
