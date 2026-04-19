import React from 'react';

export function useDialog() {
  return {
    confirm: async () => true,
    DialogPortal: <></>,
  };
}
